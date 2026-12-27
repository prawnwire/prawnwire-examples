use prawnwire_examples::config::{self, fail};
use serde_json::json;

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();
    let email = std::env::args()
        .nth(1)
        .unwrap_or_else(|| config::required("EMAIL_TO"));

    // Needs Newsletters turned on and a key with events:write. An event is about a contact, found by email or by
    // your own user id. The same idempotency key records the event once, so a retry is safe.
    let event = json!({
        "name": "plan_upgraded",
        "email": email,
        "properties": { "plan": "pro", "seat_count": 5 },
        "idempotency_key": format!("plan-upgraded-{email}"),
    });
    match client.events.send(event).await {
        Ok(recorded) => println!(
            "Recorded {} for contact {}",
            recorded["name"].as_str().unwrap_or_default(),
            recorded["contact_id"].as_str().unwrap_or_default()
        ),
        Err(error) => fail(&error),
    }
}
