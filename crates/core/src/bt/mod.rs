//! Bluetooth as a way to reach a device when no network is shared, or when the user prefers it.
//!
//! Two devices can hold only one Bluetooth serial connection of a kind between them, while the core
//! opens a connection per task. So one serial connection carries many streams (yamux), and each stream
//! then speaks exactly what a TCP connection would: the same TLS, the same trust, the same messages.
//! The systems differ only in how a serial connection is made; that part is behind [`Bluetooth`].

#[cfg(all(feature = "bluetooth", target_os = "linux"))]
mod linux;
#[cfg(all(feature = "bluetooth", windows))]
mod windows;

use std::{
    collections::HashMap,
    future::Future,
    pin::Pin,
    sync::{Arc, Mutex},
    task::{Context as Cx, Poll},
    time::{Duration, Instant},
};

use anyhow::{anyhow, bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader, ReadBuf},
    net::{TcpListener, TcpStream},
    sync::{mpsc, oneshot},
    time::timeout,
};
use tokio_util::compat::{Compat, FuturesAsyncReadCompatExt, TokioAsyncReadCompatExt};

use crate::{
    i18n::tr,
    proto::{write_msg, Req},
    tls, Core, Io, PairAt, Route, Stream,
};

/// The app's own service; a device offers it while its Bluetooth is switched on in the app.
pub const SERVICE: &str = "8c7d1f3e-5b0a-4e0e-9d64-64626473626c";

/// A serial connection nobody has used for this long is let go.
const IDLE: Duration = Duration::from_secs(30);
/// A device that did not answer is not called again before this: each call takes seconds of radio time.
pub(crate) const RETRY: Duration = Duration::from_secs(20);

pub type Later<T> = Pin<Box<dyn Future<Output = Result<T>> + Send>>;

/// A device the system's own Bluetooth settings know.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct BtDevice {
    pub mac: String,
    pub name: String,
}

/// What a system offers. Incoming connections are handed to [`Core::bt_incoming`].
pub trait Bluetooth: Send + Sync {
    /// Makes this device reachable.
    fn start(&self, core: Core) -> Later<()>;
    fn devices(&self) -> Later<Vec<BtDevice>>;
    fn connect(&self, mac: String) -> Later<Box<dyn Io>>;
}

#[derive(Default)]
pub(crate) struct State {
    system: Mutex<Option<Arc<dyn Bluetooth>>>,
    /// Reachable right now.
    on: Mutex<bool>,
    /// Open serial connections, by the other device's address.
    sessions: Mutex<HashMap<String, Session>>,
    /// One call at a time; the radio cannot do more.
    calling: tokio::sync::Mutex<()>,
    starting: tokio::sync::Mutex<()>,
    tried: Mutex<HashMap<String, Instant>>,
    bridge: Mutex<Option<(u16, String)>>,
}

#[derive(Clone)]
struct Session {
    sid: u64,
    open: mpsc::Sender<oneshot::Sender<Result<MuxStream>>>,
}

/// One stream inside a serial connection. The count of live ones tells when the connection is idle.
struct MuxStream {
    io: Compat<yamux::Stream>,
    _alive: Arc<()>,
}

impl AsyncRead for MuxStream {
    fn poll_read(mut self: Pin<&mut Self>, cx: &mut Cx<'_>, buf: &mut ReadBuf<'_>) -> Poll<std::io::Result<()>> {
        Pin::new(&mut self.io).poll_read(cx, buf)
    }
}
impl AsyncWrite for MuxStream {
    fn poll_write(mut self: Pin<&mut Self>, cx: &mut Cx<'_>, buf: &[u8]) -> Poll<std::io::Result<usize>> {
        Pin::new(&mut self.io).poll_write(cx, buf)
    }
    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Cx<'_>) -> Poll<std::io::Result<()>> {
        Pin::new(&mut self.io).poll_flush(cx)
    }
    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Cx<'_>) -> Poll<std::io::Result<()>> {
        Pin::new(&mut self.io).poll_shutdown(cx)
    }
}

/// `aa:bb:…` in any spelling, as it is stored.
pub(crate) fn clean_mac(s: &str) -> Result<String> {
    let mac = s.trim().to_uppercase().replace('-', ":");
    let parts: Vec<&str> = mac.split(':').collect();
    if parts.len() != 6 || parts.iter().any(|p| p.len() != 2 || u8::from_str_radix(p, 16).is_err()) {
        bail!(tr!("آدرس بلوتوث نامعتبر است", "Not a valid Bluetooth address"));
    }
    Ok(mac)
}

pub(crate) fn system() -> Option<Arc<dyn Bluetooth>> {
    #[cfg(all(feature = "bluetooth", target_os = "linux"))]
    return Some(Arc::new(linux::Bluez::default()));
    #[cfg(all(feature = "bluetooth", windows))]
    return Some(Arc::new(windows::Winsock));
    #[cfg(all(feature = "bluetooth", target_os = "android"))]
    return Some(Arc::new(Bridge::default()));
    #[allow(unreachable_code)]
    None
}

impl Core {
    /// Replaces the system's Bluetooth; the tests connect devices through memory this way.
    #[doc(hidden)]
    pub fn set_bluetooth(&self, b: Arc<dyn Bluetooth>) {
        *self.bt.system.lock().unwrap() = Some(b);
    }

    fn bt_system(&self) -> Result<Arc<dyn Bluetooth>> {
        self.bt.system.lock().unwrap().clone().ok_or_else(|| anyhow!(tr!("این دستگاه بلوتوث برنامه را پشتیبانی نمی‌کند", "Bluetooth is not supported on this device")))
    }

    pub(crate) fn bt_snapshot(&self, wanted: bool) -> Value {
        json!({ "supported": self.bt.system.lock().unwrap().is_some(), "on": *self.bt.on.lock().unwrap(), "wanted": wanted })
    }

    /// Makes this device reachable over Bluetooth, now and after a restart.
    pub(crate) async fn bt_start(&self) -> Result<()> {
        let sys = self.bt_system()?;
        let _one = self.bt.starting.lock().await;
        if !*self.bt.on.lock().unwrap() {
            match timeout(Duration::from_secs(15), sys.start(self.clone())).await {
                Ok(r) => r?,
                Err(_) => bail!(tr!("بلوتوث این دستگاه پاسخ نداد", "This device's Bluetooth did not answer")),
            }
            *self.bt.on.lock().unwrap() = true;
        }
        {
            let mut cfg = self.cfg.lock().unwrap();
            cfg.bt_on = true;
            cfg.save(&self.dir);
        }
        self.bt.tried.lock().unwrap().clear();
        self.changed();
        self.wake.notify_one();
        Ok(())
    }

    /// The system's Bluetooth went away (switched off, or its service stopped).
    #[allow(dead_code)]
    pub(crate) fn bt_lost(&self) {
        *self.bt.on.lock().unwrap() = false;
        self.changed();
    }

    /// Stops calling and answering. A system service that keeps listening is simply not answered.
    pub(crate) fn bt_stop(&self) {
        {
            let mut cfg = self.cfg.lock().unwrap();
            cfg.bt_on = false;
            cfg.save(&self.dir);
        }
        // Switching it on again registers the service anew, in case the system lost it.
        *self.bt.on.lock().unwrap() = false;
        self.bt.sessions.lock().unwrap().clear();
        self.drop_links(|_, r| matches!(r, Route::Bt(_)));
        self.changed();
    }

    /// Bluetooth is in use: wanted by the user and running.
    pub(crate) fn bt_active(&self) -> bool {
        *self.bt.on.lock().unwrap() && self.cfg.lock().unwrap().bt_on
    }

    pub(crate) async fn bt_devices(&self) -> Result<Vec<BtDevice>> {
        let mut list = timeout(Duration::from_secs(10), self.bt_system()?.devices()).await.map_err(|_| anyhow!(tr!("بلوتوث این دستگاه پاسخ نداد", "This device's Bluetooth did not answer")))??;
        for d in &mut list {
            d.mac = clean_mac(&d.mac)?;
        }
        list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        Ok(list)
    }

    /// Whether it is time to call this address again; counts as a call when it is.
    pub(crate) fn bt_may_try(&self, mac: &str) -> bool {
        let mut tried = self.bt.tried.lock().unwrap();
        let open = self.bt.sessions.lock().unwrap().contains_key(mac);
        let ok = open || tried.get(mac).is_none_or(|t| t.elapsed() > RETRY);
        if ok {
            tried.insert(mac.to_string(), Instant::now());
        }
        ok
    }

    /// The same as [`Core::dial`], over Bluetooth.
    pub(crate) async fn dial_bt(&self, mac: &str) -> Result<(Stream, String)> {
        if !self.bt_active() {
            bail!(tr!("بلوتوث در برنامه خاموش است", "Bluetooth is switched off in the app"));
        }
        let session = self.bt_session(mac).await?;
        let made = async {
            let (tx, rx) = oneshot::channel();
            session.open.send(tx).await.map_err(|_| anyhow!("closed"))?;
            let io: Box<dyn Io> = Box::new(rx.await??);
            let stream: Stream = self.tls.connector.connect(tls::server_name(), io).await?.into();
            let pid = tls::peer_id(&stream)?;
            anyhow::Ok((stream, pid))
        };
        match timeout(Duration::from_secs(12), made).await {
            Ok(Ok(v)) => Ok(v),
            _ => {
                // A connection that cannot carry a stream is of no use; the next call makes a new one.
                self.bt_forget(mac, session.sid);
                bail!(tr!("ارتباط بلوتوث برقرار نشد", "The Bluetooth connection did not work"))
            }
        }
    }

    async fn bt_session(&self, mac: &str) -> Result<Session> {
        let known = || self.bt.sessions.lock().unwrap().get(mac).filter(|s| !s.open.is_closed()).cloned();
        if let Some(s) = known() {
            return Ok(s);
        }
        let _one = self.bt.calling.lock().await;
        if let Some(s) = known() {
            return Ok(s);
        }
        let io = timeout(Duration::from_secs(25), self.bt_system()?.connect(mac.to_string()))
            .await
            .map_err(|_| anyhow!(tr!("آن دستگاه از راه بلوتوث پاسخ نداد", "That device did not answer over Bluetooth")))??;
        Ok(self.bt_run(mac.to_string(), io))
    }

    /// A device connected to this one over Bluetooth.
    pub fn bt_incoming(&self, mac: &str, io: Box<dyn Io>) {
        if let (true, Ok(mac)) = (self.bt_active(), clean_mac(mac)) {
            self.bt_run(mac, io);
        }
    }

    fn bt_forget(&self, mac: &str, sid: u64) {
        let mut all = self.bt.sessions.lock().unwrap();
        if all.get(mac).is_some_and(|s| s.sid == sid) {
            all.remove(mac);
        }
    }

    /// Runs one serial connection until it breaks or falls idle.
    fn bt_run(&self, mac: String, mut io: Box<dyn Io>) -> Session {
        let (open, mut asks) = mpsc::channel::<oneshot::Sender<Result<MuxStream>>>(16);
        let session = Session { sid: rand::random(), open };
        let sid = session.sid;
        self.bt.sessions.lock().unwrap().insert(mac.clone(), session.clone());
        let core = self.clone();
        tokio::spawn(async move {
            let Ok(Ok(mode)) = timeout(Duration::from_secs(10), greet(&mut io)).await else { return core.bt_forget(&mac, sid) };
            let mut cfg = yamux::Config::default();
            cfg.set_max_num_streams(64);
            cfg.set_max_connection_receive_window(Some(32 << 20));
            let mut conn = yamux::Connection::new(io.compat(), cfg, mode);
            let alive = Arc::new(());
            let mut asked: Option<oneshot::Sender<Result<MuxStream>>> = None;
            let mut used = Instant::now();
            // A connection replaced by a newer one opens nothing more, but what it carries may finish.
            let mut replaced = false;
            let mut tick = tokio::time::interval(Duration::from_secs(5));
            let wrap = |s: yamux::Stream, alive: &Arc<()>| MuxStream { io: s.compat(), _alive: alive.clone() };
            enum Ev {
                In(yamux::Stream),
                Out(yamux::Stream),
                Ended,
                Tick,
            }
            loop {
                let ev = std::future::poll_fn(|cx| {
                    if asked.is_none() && !replaced {
                        match asks.poll_recv(cx) {
                            Poll::Ready(Some(a)) => asked = Some(a),
                            Poll::Ready(None) => replaced = true,
                            Poll::Pending => {}
                        }
                    }
                    if asked.is_some() {
                        match conn.poll_new_outbound(cx) {
                            Poll::Ready(Ok(s)) => return Poll::Ready(Ev::Out(s)),
                            Poll::Ready(Err(_)) => return Poll::Ready(Ev::Ended),
                            Poll::Pending => {}
                        }
                    }
                    match conn.poll_next_inbound(cx) {
                        Poll::Ready(Some(Ok(s))) => return Poll::Ready(Ev::In(s)),
                        Poll::Ready(_) => return Poll::Ready(Ev::Ended),
                        Poll::Pending => {}
                    }
                    tick.poll_tick(cx).map(|_| Ev::Tick)
                })
                .await;
                if !core.bt_active() {
                    break;
                }
                match ev {
                    Ev::In(s) => {
                        let (c, mac, s) = (core.clone(), mac.clone(), wrap(s, &alive));
                        tokio::spawn(async move {
                            let _ = c.handle_conn(Box::new(s), Route::Bt(mac)).await;
                        });
                    }
                    Ev::Out(s) => {
                        if let Some(a) = asked.take() {
                            let _ = a.send(Ok(wrap(s, &alive)));
                        }
                    }
                    Ev::Ended => break,
                    Ev::Tick if Arc::strong_count(&alive) == 1 => {
                        if used.elapsed() > IDLE {
                            break;
                        }
                        continue;
                    }
                    Ev::Tick => {}
                }
                used = Instant::now();
            }
            core.bt_forget(&mac, sid);
            let _ = timeout(Duration::from_secs(2), std::future::poll_fn(|cx| conn.poll_close(cx))).await;
        });
        session
    }

    /// Starts pairing with a device the system's Bluetooth knows.
    pub(crate) async fn pair_bt(&self, mac: &str) -> Result<()> {
        let mac = clean_mac(mac)?;
        let (stream, pid) = self.dial_bt(&mac).await?;
        self.pair_start(stream, pid, PairAt::Bt(mac)).await
    }

    /// The user chose how this device is reached: "net" or "bt". A Bluetooth address is tried before it is kept.
    pub(crate) async fn set_peer_via(&self, pid: &str, via: &str, mac: Option<String>) -> Result<()> {
        let bt = via == "bt";
        let mac = match mac {
            Some(m) => Some(clean_mac(&m)?),
            None => self.cfg.lock().unwrap().peers.iter().find(|p| p.id == pid).and_then(|p| p.bt.clone()),
        };
        if bt {
            let mac = mac.clone().ok_or_else(|| anyhow!(tr!("اول دستگاه بلوتوث را انتخاب کن", "Choose the Bluetooth device first")))?;
            let (mut stream, id) = self.dial_bt(&mac).await?;
            if id != pid {
                bail!(tr!("این دستگاه بلوتوث، دستگاه دیگری است", "That Bluetooth device is a different device"));
            }
            // Only to end the connection properly on the other side.
            let _ = write_msg(&mut stream, &Req::Hello { info: self.info() }).await;
            let _ = stream.shutdown().await;
        }
        {
            let mut cfg = self.cfg.lock().unwrap();
            let Some(p) = cfg.peers.iter_mut().find(|p| p.id == pid) else { bail!(crate::i18n::remote("not_paired")) };
            p.via = via.to_string();
            if bt {
                p.bt = mac;
            }
            cfg.save(&self.dir);
        }
        self.drop_links(|id, r| id == pid && matches!(r, Route::Bt(_)) != bt);
        self.remote.lock().await.remove(pid);
        self.bt.tried.lock().unwrap().clear();
        self.changed();
        self.wake.notify_one();
        Ok(())
    }

    // ---- Android: the radio is behind the system's Java classes, so the shell carries the bytes over loopback.

    /// Opens the door the shell brings incoming connections to. Returns where it is and the secret it asks for.
    pub(crate) async fn bt_bridge(&self) -> Result<Value> {
        let _one = self.bt.starting.lock().await;
        let known = self.bt.bridge.lock().unwrap().clone();
        let (port, token) = match known {
            Some(v) => v,
            None => {
                let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
                let v = (listener.local_addr()?.port(), hex::encode(rand::random::<[u8; 16]>()));
                *self.bt.bridge.lock().unwrap() = Some(v.clone());
                let (core, token) = (self.clone(), v.1.clone());
                tokio::spawn(async move {
                    while let Ok((tcp, _)) = listener.accept().await {
                        let (core, token) = (core.clone(), token.clone());
                        tokio::spawn(async move {
                            tcp.set_nodelay(true).ok();
                            let mut io = BufReader::new(tcp);
                            let Ok(Ok(line)) = timeout(Duration::from_secs(5), read_line(&mut io)).await else { return };
                            if let Some((t, mac)) = line.split_once(' ') {
                                if t == token {
                                    core.bt_incoming(mac, Box::new(io));
                                }
                            }
                        });
                    }
                });
                v
            }
        };
        Ok(json!({ "port": port, "token": token, "service": SERVICE }))
    }

    /// The shell's side of the bridge is up.
    pub(crate) async fn bt_bridged(&self, port: u16) -> Result<()> {
        let token = self.bt.bridge.lock().unwrap().clone().map(|b| b.1).unwrap_or_default();
        self.set_bluetooth(Arc::new(Bridge { door: Some((port, token)) }));
        self.bt_start().await
    }
}

/// Both sides say hello first and draw lots: yamux needs one of them to be the client, and when both call
/// each other at once the systems do not always tell who called.
async fn greet(io: &mut Box<dyn Io>) -> Result<yamux::Mode> {
    let mine: [u8; 8] = rand::random();
    io.write_all(b"DBD1").await?;
    io.write_all(&mine).await?;
    io.flush().await?;
    let mut theirs = [0u8; 12];
    io.read_exact(&mut theirs).await?;
    if theirs[..4] != *b"DBD1" || theirs[4..] == mine {
        bail!("not a DastBeDast connection");
    }
    Ok(if mine[..] > theirs[4..] { yamux::Mode::Client } else { yamux::Mode::Server })
}

/// One line, read byte by byte from the buffer so that nothing after it is lost; never a long one.
async fn read_line(io: &mut BufReader<TcpStream>) -> Result<String> {
    let mut line = vec![];
    (&mut *io).take(64 << 10).read_until(b'\n', &mut line).await?;
    if line.pop() != Some(b'\n') {
        bail!("no line");
    }
    Ok(String::from_utf8(line)?)
}

/// The shell's Bluetooth, reached over loopback: a line asks for something, a line answers.
#[derive(Default)]
struct Bridge {
    door: Option<(u16, String)>,
}

impl Bridge {
    fn ask(&self, what: String) -> Later<(String, BufReader<TcpStream>)> {
        let door = self.door.clone();
        Box::pin(async move {
            let (port, token) = door.ok_or_else(|| anyhow!(tr!("بلوتوث هنوز روشن نشده است", "Bluetooth is not on yet")))?;
            let tcp = TcpStream::connect(("127.0.0.1", port)).await?;
            tcp.set_nodelay(true).ok();
            let mut io = BufReader::new(tcp);
            io.write_all(format!("{token} {what}\n").as_bytes()).await?;
            let line = read_line(&mut io).await?;
            match line.split_once(' ').unwrap_or((&line, "")) {
                ("ok", rest) => Ok((rest.to_string(), io)),
                (_, "off") => bail!(tr!("بلوتوث گوشی خاموش است", "The phone's Bluetooth is off")),
                (_, "denied") => bail!(tr!("اجازهٔ بلوتوث داده نشده است", "Bluetooth permission was not given")),
                _ => bail!(tr!("آن دستگاه از راه بلوتوث پاسخ نداد؛ بلوتوثِ برنامه باید روی آن هم روشن باشد", "That device did not answer over Bluetooth; Bluetooth must be on in its app too")),
            }
        })
    }
}

impl Bluetooth for Bridge {
    fn start(&self, _: Core) -> Later<()> {
        let up = self.door.is_some();
        Box::pin(async move {
            if !up {
                bail!(tr!("بلوتوث هنوز روشن نشده است", "Bluetooth is not on yet"));
            }
            Ok(())
        })
    }
    fn devices(&self) -> Later<Vec<BtDevice>> {
        let ask = self.ask("list".into());
        Box::pin(async move { Ok(serde_json::from_str(&ask.await?.0)?) })
    }
    fn connect(&self, mac: String) -> Later<Box<dyn Io>> {
        let ask = self.ask(format!("connect {mac}"));
        Box::pin(async move { Ok(Box::new(ask.await?.1) as Box<dyn Io>) })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses() {
        assert_eq!(clean_mac(" aa-bb-cc-00-11-22 ").unwrap(), "AA:BB:CC:00:11:22");
        for bad in ["", "aa:bb", "aa:bb:cc:dd:ee:zz", "aa:bb:cc:dd:ee:ff:00", "connect x"] {
            assert!(clean_mac(bad).is_err(), "{bad}");
        }
    }
}
