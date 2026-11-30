//! Linux: BlueZ over D-Bus. The app registers its service as a profile; BlueZ then finds it on other
//! devices, makes the connections, and hands each one over as an open file.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use anyhow::{anyhow, Result};
use tokio::sync::oneshot;
use zbus::{
    interface, proxy,
    zvariant::{ObjectPath, OwnedFd, OwnedObjectPath, OwnedValue, Value},
    Connection,
};

use super::{Bluetooth, BtDevice, Later, SERVICE};
use crate::{i18n::tr, Core, Io};

const PATH: &str = "/app/dastbedast/bluetooth";
const CHANNEL: u16 = 23;

#[derive(Default)]
struct Shared {
    conn: tokio::sync::Mutex<Option<Connection>>,
    /// Calls this device made, waiting for BlueZ to hand over the connection.
    calls: Mutex<HashMap<String, oneshot::Sender<Box<dyn Io>>>>,
}

#[derive(Default, Clone)]
pub struct Bluez(Arc<Shared>);

struct Profile {
    shared: Arc<Shared>,
    core: Core,
}

/// Device objects are named after their address: `/org/bluez/hci0/dev_AA_BB_…`.
fn mac_of(path: &str) -> Option<String> {
    path.rsplit_once("/dev_").map(|(_, m)| m.replace('_', ":"))
}

#[interface(name = "org.bluez.Profile1")]
impl Profile {
    async fn release(&self) {
        self.core.bt_lost();
    }
    async fn new_connection(&self, device: OwnedObjectPath, fd: OwnedFd, _props: HashMap<String, OwnedValue>) -> zbus::fdo::Result<()> {
        let Some(mac) = mac_of(device.as_str()) else { return Err(zbus::fdo::Error::InvalidArgs("device".into())) };
        // A Bluetooth serial socket reads and writes like any other stream socket.
        let sock = std::os::unix::net::UnixStream::from(std::os::fd::OwnedFd::from(fd));
        let failed = |e: std::io::Error| zbus::fdo::Error::Failed(e.to_string());
        sock.set_nonblocking(true).map_err(failed)?;
        let io: Box<dyn Io> = Box::new(tokio::net::UnixStream::from_std(sock).map_err(failed)?);
        let call = self.shared.calls.lock().unwrap().remove(&mac).filter(|tx| !tx.is_closed());
        match call {
            Some(tx) => {
                let _ = tx.send(io);
            }
            None => self.core.bt_incoming(&mac, io),
        }
        Ok(())
    }
    async fn request_disconnection(&self, _device: OwnedObjectPath) {}
}

#[proxy(interface = "org.bluez.ProfileManager1", default_service = "org.bluez", default_path = "/org/bluez", gen_blocking = false)]
trait ProfileManager {
    fn register_profile(&self, profile: &ObjectPath<'_>, uuid: &str, options: HashMap<&str, Value<'_>>) -> zbus::Result<()>;
}

#[proxy(interface = "org.bluez.Device1", default_service = "org.bluez", gen_blocking = false)]
trait Device {
    fn connect_profile(&self, uuid: &str) -> zbus::Result<()>;
}

type Objects = HashMap<OwnedObjectPath, HashMap<String, HashMap<String, OwnedValue>>>;

/// What the profile says about itself to the other device; BlueZ fills in nothing for a service of our own.
fn record() -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8" ?>
<record>
  <attribute id="0x0001"><sequence><uuid value="{SERVICE}" /></sequence></attribute>
  <attribute id="0x0004"><sequence>
    <sequence><uuid value="0x0100" /></sequence>
    <sequence><uuid value="0x0003" /><uint8 value="0x{CHANNEL:02x}" /></sequence>
  </sequence></attribute>
  <attribute id="0x0005"><sequence><uuid value="0x1002" /></sequence></attribute>
  <attribute id="0x0100"><text value="DastBeDast" /></attribute>
</record>"#
    )
}

fn plain(e: zbus::Error) -> anyhow::Error {
    anyhow!(tr!("بلوتوث این دستگاه: {}", "This device's Bluetooth: {}", e))
}

impl Bluez {
    async fn conn(&self) -> Result<Connection> {
        let mut c = self.0.conn.lock().await;
        if let Some(c) = c.as_ref() {
            return Ok(c.clone());
        }
        let new = Connection::system().await.map_err(plain)?;
        *c = Some(new.clone());
        Ok(new)
    }

    async fn objects(&self) -> Result<Objects> {
        let conn = self.conn().await?;
        let reply = conn
            .call_method(Some("org.bluez"), "/", Some("org.freedesktop.DBus.ObjectManager"), "GetManagedObjects", &())
            .await
            .map_err(plain)?;
        reply.body().deserialize::<Objects>().map_err(plain)
    }

    async fn register(&self, core: Core) -> Result<()> {
        let objects = self.objects().await?;
        let powered = objects.values().filter_map(|i| i.get("org.bluez.Adapter1")).any(|a| a.get("Powered").is_some_and(|v| matches!(**v, Value::Bool(true))));
        if !powered {
            anyhow::bail!(tr!("بلوتوث این دستگاه خاموش است یا بلوتوث ندارد", "This device's Bluetooth is off, or it has none"));
        }
        let conn = self.conn().await?;
        let _ = conn.object_server().at(PATH, Profile { shared: self.0.clone(), core }).await.map_err(plain)?;
        let mut opts: HashMap<&str, Value<'_>> = HashMap::new();
        opts.insert("Name", "DastBeDast".into());
        opts.insert("Channel", CHANNEL.into());
        opts.insert("RequireAuthentication", true.into());
        opts.insert("RequireAuthorization", false.into());
        opts.insert("ServiceRecord", record().into());
        let path = ObjectPath::try_from(PATH)?;
        match ProfileManagerProxy::new(&conn).await.map_err(plain)?.register_profile(&path, SERVICE, opts).await {
            Err(zbus::Error::MethodError(name, ..)) if name.as_str() == "org.bluez.Error.AlreadyExists" => Ok(()),
            r => r.map_err(plain),
        }
    }

    async fn call(&self, mac: String) -> Result<Box<dyn Io>> {
        let path = self
            .objects()
            .await?
            .into_iter()
            .find(|(p, i)| i.contains_key("org.bluez.Device1") && mac_of(p.as_str()).as_deref() == Some(&mac))
            .map(|(p, _)| p)
            .ok_or_else(|| anyhow!(tr!("این دستگاه در بلوتوث سیستم جفت نشده است", "That device is not paired in the system's Bluetooth")))?;
        let conn = self.conn().await?;
        let dev = DeviceProxy::builder(&conn).path(path).map_err(plain)?.build().await.map_err(plain)?;
        let (tx, rx) = oneshot::channel();
        self.0.calls.lock().unwrap().insert(mac.clone(), tx);
        let called = dev.connect_profile(SERVICE).await;
        if called.is_err() {
            self.0.calls.lock().unwrap().remove(&mac);
            anyhow::bail!(tr!(
                "آن دستگاه از راه بلوتوث پاسخ نداد؛ بلوتوثِ برنامه باید روی آن هم روشن باشد",
                "That device did not answer over Bluetooth; Bluetooth must be on in its app too"
            ));
        }
        Ok(rx.await?)
    }
}

impl Bluetooth for Bluez {
    fn start(&self, core: Core) -> Later<()> {
        let me = self.clone();
        Box::pin(async move { me.register(core).await })
    }
    fn devices(&self) -> Later<Vec<BtDevice>> {
        let me = self.clone();
        Box::pin(async move {
            Ok(me
                .objects()
                .await?
                .into_iter()
                .filter_map(|(path, i)| {
                    let d = i.get("org.bluez.Device1")?;
                    if !matches!(**d.get("Paired")?, Value::Bool(true)) {
                        return None;
                    }
                    let name = match d.get("Alias").map(|v| &**v) {
                        Some(Value::Str(s)) => s.to_string(),
                        _ => String::new(),
                    };
                    Some(BtDevice { mac: mac_of(path.as_str())?, name })
                })
                .collect())
        })
    }
    fn connect(&self, mac: String) -> Later<Box<dyn Io>> {
        let me = self.clone();
        Box::pin(async move { me.call(mac).await })
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn addresses_from_objects() {
        assert_eq!(super::mac_of("/org/bluez/hci0/dev_AA_BB_CC_00_11_22").as_deref(), Some("AA:BB:CC:00:11:22"));
        assert_eq!(super::mac_of("/org/bluez/hci0"), None);
    }
}
