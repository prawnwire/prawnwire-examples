use prawnwire::ContactUpsert;
use prawnwire_examples::config::{self, fail};
use prawnwire_examples::token;

// Step 2 of double opt-in: the token from the link proves the person owns the address.
//   cargo run --example double_optin_confirm -- <token>
#[tokio::main]
async fn main() {
    config::load_env();
    let token = std::env::args().nth(1).unwrap_or_default();
    let Some(payload) = token::read(&token, &config::required("DOUBLE_OPTIN_SECRET")) else {
        eprintln!("That link is not valid or has expired. Ask for a new one.");
        std::process::exit(1);
    };
    let client = config::client();

    // A new contact needs a consent statement: where and how the person agreed. It is stored with the contact.
    let mut contact = ContactUpsert::new(&payload.email)
        .with_consent_statement(format!("Confirmed by email link on {}", now()))
        .with_tags(["double-opt-in"]);
    if let Some(name) = &payload.name {
        contact = contact.with_name(name);
    }

    match client.contacts.upsert(contact).await {
        Ok(result) => println!(
            "{} {} ({:?})",
            if result.created {
                "Subscribed"
            } else {
                "Already subscribed"
            },
            result.contact.email,
            result.contact.status
        ),
        Err(error) => fail(&error),
    }
}

fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
