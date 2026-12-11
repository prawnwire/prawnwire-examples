use prawnwire::{Attachment, SendEmail};
use prawnwire_examples::config::{self, fail};

// A 1x1 PNG, base64 encoded. Use your own logo in real mail.
const LOGO: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();

    let message = SendEmail::new(
        config::required("EMAIL_FROM"),
        config::required("EMAIL_TO"),
        "An inline image",
    )
    // The HTML points at the attachment with cid:<content id>.
    .with_html(r#"<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">"#)
    .with_text("Our logo is shown in the HTML version of this message.")
    .with_attachment(
        Attachment::from_base64("logo.png", LOGO)
            .with_content_type("image/png")
            .with_content_id("logo"),
    )
    .with_tag("with-cid-attachments");

    match client.emails.send(message).await {
        Ok(sent) => println!("Queued message {}", sent.message_id),
        Err(error) => fail(&error),
    }
}
