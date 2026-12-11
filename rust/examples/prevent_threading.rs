use prawnwire::SendEmail;
use prawnwire_examples::config::{self, fail};
use uuid::Uuid;

// Gmail groups messages to one person that share a subject into one conversation. For mail where each
// message stands alone (alerts, receipts, codes), give every message its own value in a header Gmail
// does not show. X-Entity-Ref-ID is the usual choice.
#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();

    for attempt in [1, 2] {
        let message = SendEmail::new(
            config::required("EMAIL_FROM"),
            config::required("EMAIL_TO"),
            "Your daily alert",
        )
        .with_text(format!(
            "Alert number {attempt}. It should not be grouped with the other one."
        ))
        .with_header("X-Entity-Ref-ID", Uuid::new_v4().to_string())
        .with_tag("prevent-threading");
        match client.emails.send(message).await {
            Ok(sent) => println!("Queued alert {attempt}: {}", sent.message_id),
            Err(error) => fail(&error),
        }
    }
}
