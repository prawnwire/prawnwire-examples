use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::routing::post;
use axum::Router;
use prawnwire_examples::config;
use prawnwire_examples::inbound::Inbound;

// An agent mailbox receives mail, Prawnwire posts agent.message.received to this server, and the server
// answers in the same thread. Create the endpoint with client.agent_webhooks.create (the signing secret is
// shown once) and set PRAWNWIRE_WEBHOOK_SECRET to it.
async fn webhook(
    State(inbound): State<Arc<Inbound>>,
    headers: HeaderMap,
    body: Bytes,
) -> StatusCode {
    // Bytes is the raw body: the signature covers exactly these bytes.
    let signature = headers
        .get("prawnwire-signature")
        .and_then(|value| value.to_str().ok());
    StatusCode::from_u16(inbound.handle(&body, signature).await)
        .unwrap_or(StatusCode::INTERNAL_SERVER_ERROR)
}

#[tokio::main]
async fn main() {
    config::load_env();
    let inbound = Arc::new(Inbound::new(
        config::client(),
        config::required("PRAWNWIRE_WEBHOOK_SECRET"),
    ));
    let port = std::env::var("PORT").unwrap_or_else(|_| "3001".to_owned());

    let app = Router::new()
        .route("/webhooks/prawnwire", post(webhook))
        .with_state(inbound);
    let listener = tokio::net::TcpListener::bind(format!("127.0.0.1:{port}"))
        .await
        .expect("the port is free");
    println!("Listening on http://localhost:{port}/webhooks/prawnwire");
    axum::serve(listener, app).await.expect("the server runs");
}
