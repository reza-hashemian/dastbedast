//! Windows: Bluetooth serial sockets of Winsock.

use std::{
    io::{Read, Write},
    mem::{size_of, zeroed},
    net::{Shutdown, TcpStream},
    os::windows::io::FromRawSocket,
    sync::atomic::{AtomicBool, Ordering},
};

use anyhow::{anyhow, bail, Result};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use windows_sys::{
    core::GUID,
    Win32::{
        Devices::Bluetooth::{
            BluetoothFindDeviceClose, BluetoothFindFirstDevice, BluetoothFindNextDevice, BLUETOOTH_DEVICE_INFO, BLUETOOTH_DEVICE_SEARCH_PARAMS, BTHPROTO_RFCOMM,
            NS_BTH, SOCKADDR_BTH,
        },
        Networking::WinSock::{
            accept, bind, closesocket, connect, getsockname, listen, socket, WSASetServiceW, CSADDR_INFO, INVALID_SOCKET, RNRSERVICE_REGISTER, SOCKADDR, SOCKET,
            SOCKET_ADDRESS, SOCK_STREAM, WSAQUERYSETW,
        },
    },
};

use super::{Bluetooth, BtDevice, Later, SERVICE};
use crate::{i18n::tr, Core, Io};

const AF_BTH: u16 = 32;
const ANY_PORT: u32 = u32::MAX;

pub struct Winsock;

/// The door is open.
static OPEN: AtomicBool = AtomicBool::new(false);

fn service() -> GUID {
    GUID::from_u128(u128::from_str_radix(&SERVICE.replace('-', ""), 16).expect("constant"))
}

fn mac_text(v: u64) -> String {
    (0..6).rev().map(|i| format!("{:02X}", (v >> (i * 8)) & 0xff)).collect::<Vec<_>>().join(":")
}

fn mac_number(s: &str) -> Result<u64> {
    Ok(u64::from_str_radix(&s.replace(':', ""), 16)?)
}

fn off() -> anyhow::Error {
    anyhow!(tr!("بلوتوث این دستگاه خاموش است یا بلوتوث ندارد ({})", "This device's Bluetooth is off, or it has none ({})", std::io::Error::last_os_error()))
}

/// Serial sockets cannot join the system's async queue here, so two threads carry the bytes.
fn pipe(s: SOCKET) -> Result<Box<dyn Io>> {
    // SAFETY: `s` is an open stream socket nobody else owns; only plain reads and writes are done on it.
    let sock = unsafe { TcpStream::from_raw_socket(s as _) };
    let (near, far) = tokio::io::duplex(64 << 10);
    let (mut far_r, mut far_w) = tokio::io::split(far);
    let rt = tokio::runtime::Handle::current();
    let (mut sr, mut sw) = (sock.try_clone()?, sock);
    let rt2 = rt.clone();
    std::thread::Builder::new().name("dbd-bt-in".into()).spawn(move || {
        let mut buf = vec![0u8; 16 << 10];
        while let Ok(n) = sr.read(&mut buf) {
            if n == 0 || rt.block_on(far_w.write_all(&buf[..n])).is_err() {
                break;
            }
        }
        let _ = rt.block_on(far_w.shutdown());
        let _ = sr.shutdown(Shutdown::Both);
    })?;
    std::thread::Builder::new().name("dbd-bt-out".into()).spawn(move || {
        let mut buf = vec![0u8; 16 << 10];
        while let Ok(n) = rt2.block_on(far_r.read(&mut buf)) {
            if n == 0 || sw.write_all(&buf[..n]).is_err() {
                break;
            }
        }
        let _ = sw.shutdown(Shutdown::Both);
    })?;
    Ok(Box::new(near))
}

fn new_socket() -> Result<SOCKET> {
    // The standard library sets Winsock up on its first use; by now the core listens on TCP.
    let s = unsafe { socket(AF_BTH as i32, SOCK_STREAM, BTHPROTO_RFCOMM as i32) };
    if s == INVALID_SOCKET {
        return Err(off());
    }
    Ok(s)
}

/// Listens and tells the system's directory of services about it.
fn open_door() -> Result<SOCKET> {
    let s = new_socket()?;
    unsafe {
        let mut at = SOCKADDR_BTH { addressFamily: AF_BTH, btAddr: 0, serviceClassId: zeroed(), port: ANY_PORT };
        let mut len = size_of::<SOCKADDR_BTH>() as i32;
        let p = &mut at as *mut SOCKADDR_BTH as *mut SOCKADDR;
        if bind(s, p, len) != 0 || listen(s, 4) != 0 || getsockname(s, p, &mut len) != 0 {
            let e = off();
            closesocket(s);
            return Err(e);
        }
        let mut class = service();
        let mut name: Vec<u16> = "DastBeDast\0".encode_utf16().collect();
        let mut addr = CSADDR_INFO {
            LocalAddr: SOCKET_ADDRESS { lpSockaddr: p, iSockaddrLength: len },
            RemoteAddr: SOCKET_ADDRESS { lpSockaddr: p, iSockaddrLength: len },
            iSocketType: SOCK_STREAM,
            iProtocol: BTHPROTO_RFCOMM as i32,
        };
        let mut q: WSAQUERYSETW = zeroed();
        q.dwSize = size_of::<WSAQUERYSETW>() as u32;
        q.lpszServiceInstanceName = name.as_mut_ptr();
        q.lpServiceClassId = &mut class;
        q.dwNameSpace = NS_BTH;
        q.dwNumberOfCsAddrs = 1;
        q.lpcsaBuffer = &mut addr;
        if WSASetServiceW(&q, RNRSERVICE_REGISTER, 0) != 0 {
            let e = off();
            closesocket(s);
            return Err(e);
        }
    }
    Ok(s)
}

fn call(mac: &str) -> Result<SOCKET> {
    let at = SOCKADDR_BTH { addressFamily: AF_BTH, btAddr: mac_number(mac)?, serviceClassId: service(), port: 0 };
    let s = new_socket()?;
    if unsafe { connect(s, &at as *const SOCKADDR_BTH as *const SOCKADDR, size_of::<SOCKADDR_BTH>() as i32) } != 0 {
        unsafe { closesocket(s) };
        bail!(tr!(
            "آن دستگاه از راه بلوتوث پاسخ نداد؛ بلوتوثِ برنامه باید روی آن هم روشن باشد",
            "That device did not answer over Bluetooth; Bluetooth must be on in its app too"
        ));
    }
    Ok(s)
}

fn paired() -> Vec<BtDevice> {
    let mut out = vec![];
    unsafe {
        let mut what: BLUETOOTH_DEVICE_SEARCH_PARAMS = zeroed();
        what.dwSize = size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32;
        what.fReturnAuthenticated = 1;
        let mut d: BLUETOOTH_DEVICE_INFO = zeroed();
        d.dwSize = size_of::<BLUETOOTH_DEVICE_INFO>() as u32;
        let find = BluetoothFindFirstDevice(&what, &mut d);
        if find.is_null() {
            return out;
        }
        loop {
            let end = d.szName.iter().position(|c| *c == 0).unwrap_or(d.szName.len());
            out.push(BtDevice { mac: mac_text(d.Address.Anonymous.ullLong), name: String::from_utf16_lossy(&d.szName[..end]) });
            if BluetoothFindNextDevice(find, &mut d) == 0 {
                break;
            }
        }
        BluetoothFindDeviceClose(find);
    }
    out
}

impl Bluetooth for Winsock {
    fn start(&self, core: Core) -> Later<()> {
        Box::pin(async move {
            // Switched off and on again in the app: the door has stayed open all along.
            if OPEN.swap(true, Ordering::SeqCst) {
                return Ok(());
            }
            let opened = match tokio::task::spawn_blocking(open_door).await {
                Ok(r) => r,
                Err(e) => Err(e.into()),
            };
            let door = match opened {
                Ok(d) => d,
                Err(e) => {
                    OPEN.store(false, Ordering::SeqCst);
                    return Err(e);
                }
            };
            let rt = tokio::runtime::Handle::current();
            std::thread::Builder::new().name("dbd-bt-door".into()).spawn(move || {
                let _in = rt.enter();
                loop {
                    let mut at: SOCKADDR_BTH = unsafe { zeroed() };
                    let mut len = size_of::<SOCKADDR_BTH>() as i32;
                    let s = unsafe { accept(door, &mut at as *mut SOCKADDR_BTH as *mut SOCKADDR, &mut len) };
                    if s == INVALID_SOCKET {
                        break;
                    }
                    if let Ok(io) = pipe(s) {
                        core.bt_incoming(&mac_text(at.btAddr & 0xffff_ffff_ffff), io);
                    }
                }
                unsafe { closesocket(door) };
                OPEN.store(false, Ordering::SeqCst);
                core.bt_lost();
            })?;
            Ok(())
        })
    }
    fn devices(&self) -> Later<Vec<BtDevice>> {
        Box::pin(async move { Ok(tokio::task::spawn_blocking(paired).await?) })
    }
    fn connect(&self, mac: String) -> Later<Box<dyn Io>> {
        Box::pin(async move {
            let s = tokio::task::spawn_blocking(move || call(&mac)).await??;
            pipe(s)
        })
    }
}

