use prawnwire::{ContactUpsert, ListContacts};
use prawnwire_examples::config::{self, fail};

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();
    let email = std::env::args()
        .nth(1)
        .unwrap_or_else(|| config::required("EMAIL_TO"));

    // Needs Newsletters turned on for the organization and a key with contacts:write.
    // A new contact needs a consent statement. Someone who unsubscribed, bounced or complained is never
    // resubscribed: the API refuses with code 1241 and changes nothing.
    let upsert = ContactUpsert::new(&email)
        .with_name("Grace Example")
        .with_tags(["customer"])
        .with_consent_statement("Ticked the newsletter box at checkout");
    match client.contacts.upsert(upsert).await {
        Ok(result) => println!(
            "{} {} {:?}",
            if result.created { "Created" } else { "Updated" },
            result.contact.id,
            result.contact.status
        ),
        Err(error) => fail(&error),
    }

    // Look one contact up by email (needs contacts:read).
    match client
        .contacts
        .list(ListContacts::new().with_email(&email))
        .await
    {
        Ok(page) => println!(
            "Found {} contact(s). Tags: {}",
            page.contacts.len(),
            page.contacts
                .first()
                .map(|contact| contact.tags.join(", "))
                .unwrap_or_default()
        ),
        Err(error) => fail(&error),
    }
}
