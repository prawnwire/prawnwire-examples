use prawnwire::SendEmail;
use prawnwire_examples::config::{self, fail};

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();

    let message = SendEmail::new(
        config::required("EMAIL_FROM"),
        config::required("EMAIL_TO"),
        "Hello from Prawnwire",
    )
    .with_html(
        "<p>It works. This message was sent with the <strong>Prawnwire</strong> Rust crate.</p>",
    )
    // A plain text part next to the HTML helps spam filters and text-only clients.
    .with_text("It works. This message was sent with the Prawnwire Rust crate.")
    .with_tag("basic-send");

    match client.emails.send(message).await {
        Ok(sent) => println!(
            "Queued message {} at {}",
            sent.message_id, sent.submitted_at
        ),
        Err(error) => fail(&error),
    }
}
