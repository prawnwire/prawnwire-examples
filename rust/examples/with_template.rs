use prawnwire::SendTemplate;
use prawnwire_examples::config::{self, fail};
use serde_json::json;

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();

    // Run once with --create to make the template. Its alias is "receipt".
    if std::env::args().any(|argument| argument == "--create") {
        let template = json!({
            "name": "Receipt",
            "alias": "receipt",
            "subject": "Receipt {{receipt_id}}",
            "html_body": "<p>Hi {{name}}, thanks for your order {{receipt_id}}.</p>",
            "text_body": "Hi {{name}}, thanks for your order {{receipt_id}}.",
        });
        match client.templates.create(template).await {
            Ok(_) => println!("Created the receipt template"),
            Err(error) => fail(&error),
        }
    }

    // The keys of the model are yours and are never renamed. A value the template writes outside any section is
    // required: leave receipt_id out and the API refuses with code 1120.
    let message = SendTemplate::with_alias(
        config::required("EMAIL_FROM"),
        config::required("EMAIL_TO"),
        "receipt",
        json!({ "name": "Grace", "receipt_id": "R-1042", "items": [{ "title": "Seat", "price": "$5" }] }),
    )
    .with_tag("with-template");

    match client.emails.send_with_template(message).await {
        Ok(sent) => println!(
            "Queued message {} at {}",
            sent.message_id, sent.submitted_at
        ),
        Err(error) => fail(&error),
    }
}
