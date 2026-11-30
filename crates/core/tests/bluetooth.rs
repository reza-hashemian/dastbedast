//! Devices that share no network and reach each other over Bluetooth. The radio is played by memory;
//! everything above it is the real thing.

mod common;

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use common::*;
use dbd_core::{
    bt::{Bluetooth, BtDevice, Later},
    Core, Io,
};
use serde_json::json;

type Air = Arc<Mutex<HashMap<String, Core>>>;

struct Radio {
    mac: String,
    air: Air,
}

impl Bluetooth for Radio {
    fn start(&self, core: Core) -> Later<()> {
        self.air.lock().unwrap().insert(self.mac.clone(), core);
        Box::pin(async { Ok(()) })
    }
    fn devices(&self) -> Later<Vec<BtDevice>> {
        let list = self.air.lock().unwrap().keys().filter(|m| **m != self.mac).map(|m| BtDevice { mac: m.clone(), name: format!("dev {m}") }).collect();
        Box::pin(async { Ok(list) })
    }
    fn connect(&self, mac: String) -> Later<Box<dyn Io>> {
        let (other, me) = (self.air.lock().unwrap().get(&mac).cloned(), self.mac.clone());
        Box::pin(async move {
            let other = other.ok_or_else(|| anyhow::anyhow!("out of range"))?;
            let (a, b) = tokio::io::duplex(4096);
            other.bt_incoming(&me, Box::new(b));
            Ok(Box::new(a) as Box<dyn Io>)
        })
    }
}

const A: &str = "AA:00:00:00:00:01";
const B: &str = "BB:00:00:00:00:02";

async fn two(tag: &str) -> (Device, Device) {
    let air = Air::default();
    let (a, b) = (Device::start(&format!("{tag}-a")).await, Device::start(&format!("{tag}-b")).await);
    for (d, mac) in [(&a, A), (&b, B)] {
        d.core.set_bluetooth(Arc::new(Radio { mac: mac.into(), air: air.clone() }));
        assert_eq!(d.snap()["bt"], json!({ "supported": true, "on": false, "wanted": false }));
    }
    (a, b)
}

async fn confirm(a: &Device, b: &Device) {
    until("pair prompts", || a.snap()["pairs"].as_array().unwrap().len() == 1 && b.snap()["pairs"].as_array().unwrap().len() == 1).await;
    let (pa, pb) = (a.snap()["pairs"][0].clone(), b.snap()["pairs"][0].clone());
    assert_eq!(pa["sas"], pb["sas"]);
    a.call("pair_decide", json!({ "id": pa["id"], "ok": true })).await;
    b.call("pair_decide", json!({ "id": pb["id"], "ok": true })).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn pair_and_send_over_bluetooth() {
    let (a, b) = two("bt").await;
    let (a_id, b_id) = (a.core.id.clone(), b.core.id.clone());

    // Off until the user switches it on.
    assert!(a.core.call("pair_bt", json!({ "mac": B })).await.is_err());
    a.call("bt_start", json!({})).await;
    assert!(a.core.call("pair_bt", json!({ "mac": B })).await.is_err(), "the other side is off");
    b.call("bt_start", json!({})).await;
    assert_eq!(a.call("bt_devices", json!({})).await, json!([{ "mac": B, "name": format!("dev {B}") }]));

    // The same rules as on a network: "new connection" must be open, and both sides compare the code.
    assert!(a.core.call("pair_bt", json!({ "mac": B })).await.is_err());
    b.call("pairing_open", json!({})).await;
    a.call("pair_bt", json!({ "mac": B.to_lowercase() })).await;
    confirm(&a, &b).await;
    until("linked", || a.peer(&b_id)["link"] == "bt" && b.peer(&a_id)["link"] == "bt").await;
    assert_eq!(a.peer(&b_id)["via"], "bt");
    assert_eq!(b.peer(&a_id)["bt"], A);
    assert!(a.peer(&b_id)["addrs"].as_array().unwrap().is_empty(), "no network address is made up");

    // Files go both ways at once over the one connection, whoever made it.
    let (da, db) = (random(3 << 20), random(2 << 20));
    for (d, id) in [(&a, &b_id), (&b, &a_id)] {
        d.call("set_peer_mode", json!({ "id": id, "mode": "auto" })).await;
    }
    let ta = a.call("send", json!({ "peer": b_id, "paths": [a.file("one.bin", &da)] })).await["id"].as_str().unwrap().to_string();
    let tb = b.call("send", json!({ "peer": a_id, "paths": [b.file("two.bin", &db)] })).await["id"].as_str().unwrap().to_string();
    until("sent", || a.transfer_state(&ta) == "done" && b.transfer_state(&tb) == "done").await;
    assert!(std::fs::read(b.dir.join("inbox").join("one.bin")).unwrap() == da);
    assert!(std::fs::read(a.dir.join("inbox").join("two.bin")).unwrap() == db);

    // Switched off, the link ends; switched on, it comes back by itself.
    b.call("bt_stop", json!({})).await;
    until("down", || a.peer(&b_id)["online"] == false && b.peer(&a_id)["online"] == false).await;
    b.call("bt_start", json!({})).await;
    a.call("bt_start", json!({})).await;
    until("up again", || a.peer(&b_id)["link"] == "bt").await;
}

#[tokio::test(flavor = "multi_thread")]
async fn switch_between_network_and_bluetooth() {
    let (a, b) = two("via").await;
    let (a_id, b_id) = (a.core.id.clone(), b.core.id.clone());
    pair(&a, &b).await;
    assert_eq!(a.peer(&b_id)["link"], "net");
    a.call("bt_start", json!({})).await;
    b.call("bt_start", json!({})).await;

    // Nothing changes when the address is missing or wrong.
    for args in [json!({ "id": b_id, "via": "bt" }), json!({ "id": b_id, "via": "bt", "mac": A }), json!({ "id": b_id, "via": "bt", "mac": "x" })] {
        assert!(a.core.call("set_peer_via", args).await.is_err());
        assert_eq!(a.peer(&b_id)["via"], "net");
        assert_eq!(a.peer(&b_id)["link"], "net");
    }

    a.call("set_peer_via", json!({ "id": b_id, "via": "bt", "mac": B })).await;
    until("over bluetooth", || a.peer(&b_id)["link"] == "bt" && b.peer(&a_id)["link"] == "bt").await;
    // The other side keeps trying the network; it must not take the link back.
    tokio::time::sleep(std::time::Duration::from_secs(7)).await;
    assert_eq!(a.peer(&b_id)["link"], "bt");

    a.call("set_peer_via", json!({ "id": b_id, "via": "net" })).await;
    until("over the network", || a.peer(&b_id)["link"] == "net" && b.peer(&a_id)["link"] == "net").await;
    // The address is remembered for the next time, on both sides.
    b.call("set_peer_via", json!({ "id": a_id, "via": "bt" })).await;
    until("the other side chose", || a.peer(&b_id)["link"] == "bt" && b.peer(&a_id)["link"] == "bt").await;
}
