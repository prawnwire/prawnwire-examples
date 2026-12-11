//! The confirmation link token: base64url(JSON payload) + "." + HMAC SHA-256 of that text, base64url.
//! The expiry is inside the signed payload, so nothing has to be stored.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

#[derive(Debug, Serialize, Deserialize)]
pub struct Payload {
    pub email: String,
    pub name: Option<String>,
    /// Unix seconds.
    pub exp: i64,
}

fn mac(secret: &str) -> Hmac<Sha256> {
    Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("HMAC takes a key of any length")
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

pub fn create(email: &str, name: Option<&str>, secret: &str, ttl_seconds: u64) -> String {
    let payload = Payload {
        email: email.to_owned(),
        name: name.map(str::to_owned),
        exp: now() + ttl_seconds as i64,
    };
    let body = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&payload).expect("a payload is JSON"));
    let mut mac = mac(secret);
    mac.update(body.as_bytes());
    format!(
        "{body}.{}",
        URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes())
    )
}

/// The payload when the signature is genuine and the token has not expired, otherwise None.
pub fn read(token: &str, secret: &str) -> Option<Payload> {
    let (body, signature) = token.split_once('.')?;
    let signature = URL_SAFE_NO_PAD.decode(signature).ok()?;
    let mut mac = mac(secret);
    mac.update(body.as_bytes());
    // verify_slice compares in constant time.
    mac.verify_slice(&signature).ok()?;
    let payload: Payload = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(body).ok()?).ok()?;
    (payload.exp > now()).then_some(payload)
}
