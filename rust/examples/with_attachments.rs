use prawnwire::{Attachment, SendEmail};
use prawnwire_examples::config::{self, fail};

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();

    // Bytes are base64 encoded for you. Attachment::from_base64 takes text you encoded yourself.
    let report = Attachment::from_bytes(
        "report.csv",
        "name,plan\nGrace Example,pro\nLinus Example,free\n",
    )
    .with_content_type("text/csv");

    // Any file works the same way: attachments can also come straight from disk.
    let manifest = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml"))
        .expect("Cargo.toml is readable");
    let manifest = Attachment::from_bytes("Cargo.toml", manifest).with_content_type("text/plain");

    let message = SendEmail::new(
        config::required("EMAIL_FROM"),
        config::required("EMAIL_TO"),
        "Your report",
    )
    .with_text("The report and the manifest are attached.")
    .with_attachment(report)
    .with_attachment(manifest)
    .with_tag("with-attachments");

    match client.emails.send(message).await {
        Ok(sent) => println!("Queued message {}", sent.message_id),
        Err(error) => fail(&error),
    }
}
