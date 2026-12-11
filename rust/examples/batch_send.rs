use prawnwire::{BatchResult, SendEmail};
use prawnwire_examples::config::{self, fail};

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();
    let from = config::required("EMAIL_FROM");

    // Recipients come from the command line. The default list ends with an address that is not valid, to show
    // what a refusal inside a batch looks like.
    let mut recipients: Vec<String> = std::env::args().skip(1).collect();
    if recipients.is_empty() {
        recipients = vec![config::required("EMAIL_TO"), "not-an-address".to_owned()];
    }

    let messages: Vec<SendEmail> = recipients
        .iter()
        .map(|to| {
            SendEmail::new(from.as_str(), to.as_str(), "Your weekly summary")
                .with_text("Here is what happened this week.")
                .with_tag("batch-send")
        })
        .collect();

    // One request for up to 500 messages. The call itself only fails when the whole request does
    // (bad key, rate limit, network). A message the API refuses comes back as BatchResult::Refused.
    let results = match client.emails.send_batch(messages).await {
        Ok(results) => results,
        Err(error) => fail(&error),
    };

    let mut refused = 0;
    for (to, result) in recipients.iter().zip(&results) {
        match result {
            BatchResult::Sent(sent) => println!("sent     {to} {}", sent.message_id),
            BatchResult::Refused(refusal) => {
                refused += 1;
                println!(
                    "refused  {to} code {}: {}",
                    refusal.error_code, refusal.message
                );
            }
        }
    }
    println!("{} sent, {refused} refused", results.len() - refused);
}
