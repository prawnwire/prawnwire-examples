use prawnwire::SendEmail;
use prawnwire_examples::config::{self, fail};
use prawnwire_examples::token;
use prawnwire_examples::validate::{escape_html, is_email};

// Step 1 of double opt-in: email a confirmation link. Nobody is added to the list yet.
//   cargo run --example double_optin_subscribe -- grace@example.org "Grace Example"
#[tokio::main]
async fn main() {
    config::load_env();
    let mut args = std::env::args().skip(1);
    let email = args.next().unwrap_or_default();
    let name = args.next();
    if !is_email(&email) {
        eprintln!("Usage: double_optin_subscribe <email> [\"Name\"]");
        std::process::exit(1);
    }
    let client = config::client();

    // The token carries the address and its expiry, signed with a secret only this app knows.
    // Nothing is stored: confirming means checking the signature.
    let ttl = config::ttl_seconds();
    let token = token::create(
        &email,
        name.as_deref(),
        &config::required("DOUBLE_OPTIN_SECRET"),
        ttl,
    );
    let link = format!(
        "{}/double-optin/confirm?token={token}",
        config::required("APP_URL")
    );

    let message = SendEmail::new(config::required("EMAIL_FROM"), email.as_str(), "Confirm your subscription")
        .with_html(format!(
            "<p>Hi {},</p><p><a href=\"{link}\">Confirm your subscription</a></p><p>The link works for {} minutes.</p>",
            escape_html(name.as_deref().unwrap_or("there")),
            ttl / 60
        ))
        .with_text(format!("Confirm your subscription: {link}"))
        .with_tag("double-optin");

    match client.emails.send(message).await {
        Ok(sent) => println!("Confirmation sent: {}", sent.message_id),
        Err(error) => fail(&error),
    }
}
