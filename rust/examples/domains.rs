use prawnwire_examples::config::{self, fail};

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();

    // Needs a key with the domains:read scope.
    let domains = match client.domains.list().await {
        Ok(domains) => domains,
        Err(error) => fail(&error),
    };
    if domains.is_empty() {
        println!("No domains yet. Add one in the Prawnwire console.");
    }
    for domain in domains {
        println!(
            "{:<28} {:<10} verified: {}",
            domain.domain,
            format!("{:?}", domain.status),
            domain.verified_at.as_deref().unwrap_or("not yet")
        );
    }
}
