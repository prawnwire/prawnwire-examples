use std::collections::HashSet;
use std::sync::Mutex;

use prawnwire::webhooks::verify_signature;
use prawnwire::{OutgoingMessage, Prawnwire};
use serde_json::Value;

/// Handles deliveries of the agent.message.received webhook.
pub struct Inbound {
    client: Prawnwire,
    secret: String,
    /// Event ids already answered. Use a shared store (a table, Redis) when more than one process runs.
    handled: Mutex<HashSet<String>>,
}

impl Inbound {
    pub fn new(client: Prawnwire, secret: String) -> Self {
        Self {
            client,
            secret,
            handled: Mutex::new(HashSet::new()),
        }
    }

    /// `raw_body` is the body exactly as it arrived: the signature covers those bytes, so it is checked before
    /// anything is parsed. Returns the HTTP status to answer with.
    pub async fn handle(&self, raw_body: &[u8], signature: Option<&str>) -> u16 {
        if !verify_signature(raw_body, signature.unwrap_or(""), &self.secret) {
            return 400;
        }
        let Ok(event) = serde_json::from_slice::<Value>(raw_body) else {
            return 400;
        };
        // Other events, and an event we already answered (Prawnwire retries), need nothing more.
        let id = event["id"].as_str().unwrap_or_default();
        if event["type"] != "agent.message.received" || self.handled.lock().unwrap().contains(id) {
            return 204;
        }
        let (Some(mailbox), Some(message_id)) = (
            event
                .pointer("/data/detail/mailbox")
                .and_then(Value::as_str),
            event
                .pointer("/data/detail/messageId")
                .and_then(Value::as_str),
        ) else {
            return 400;
        };

        // The webhook carries only a pointer. Read the message to get its text and links.
        let mail = match self
            .client
            .agent_mailboxes
            .messages
            .get(mailbox, message_id)
            .await
        {
            Ok(mail) => mail,
            Err(error) => return failed(&error),
        };
        // Never answer the mailbox's own mail: two agents replying to each other never stop.
        if mail.from.iter().all(|sender| sender.address != mailbox) {
            let reply = OutgoingMessage::reply(&mail.id).with_text(format!(
                "Thanks for your message \"{}\". A person will read it and answer soon.",
                mail.subject
            ));
            if let Err(error) = self
                .client
                .agent_mailboxes
                .messages
                .send(mailbox, reply)
                .await
            {
                return failed(&error);
            }
        }
        self.handled.lock().unwrap().insert(id.to_owned());
        204
    }
}

/// Log the status and code only. A non 2xx answer makes Prawnwire deliver the event again.
fn failed(error: &prawnwire::Error) -> u16 {
    eprintln!(
        "inbound failed: status={} code={}",
        error.status, error.code
    );
    500
}
