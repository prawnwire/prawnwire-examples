use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, RawQuery, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use prawnwire::{Attachment, BatchResult, ContactUpsert, ListContacts, Prawnwire, SendEmail};
use prawnwire_examples::config;
use prawnwire_examples::inbound::Inbound;
use prawnwire_examples::token;
use prawnwire_examples::validate::{escape_html, is_email, is_line, is_text};
use serde_json::{json, Value};
use uuid::Uuid;

struct AppState {
    // One client for the whole process. The API key stays on the server and is never sent to a browser.
    client: Prawnwire,
    inbound: Inbound,
    from: String,
    app_url: String,
    optin_secret: String,
}

type App = State<Arc<AppState>>;

// A 1x1 PNG. Use your own logo in real mail.
const LOGO: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const EXPIRED: &str = "<p>This link is not valid or has expired. Please subscribe again.</p>";

/// The JSON body, or null when there is none or it is not JSON. Validation then refuses it. (Taking the bytes
/// ourselves keeps the parser's error text out of the answer.)
fn json_body(body: &Bytes) -> Value {
    serde_json::from_slice(body).unwrap_or(Value::Null)
}

fn text<'a>(body: &'a Value, key: &str) -> Option<&'a str> {
    body.get(key).and_then(Value::as_str)
}

fn invalid(fields: &[&str]) -> Response {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "error": "invalid_request", "fields": fields })),
    )
        .into_response()
}

/// Log what went wrong without the message body or the key, and give the caller a fixed answer.
fn failed(what: &str, error: &prawnwire::Error) -> Response {
    eprintln!("{what} failed: status={} code={}", error.status, error.code);
    let error = format!("{}_failed", what.replace(' ', "_"));
    (StatusCode::BAD_GATEWAY, Json(json!({ "error": error }))).into_response()
}

fn accepted(id: &str) -> Response {
    (StatusCode::ACCEPTED, Json(json!({ "id": id }))).into_response()
}

fn html(status: StatusCode, body: String) -> Response {
    (status, Html(body)).into_response()
}

fn query_value(query: Option<String>, key: &str) -> Option<String> {
    let query = query?;
    let found = form_urlencoded::parse(query.as_bytes()).find(|(name, _)| name == key);
    found.map(|(_, value)| value.into_owned())
}

async fn health() -> Json<Value> {
    Json(json!({ "status": "ok" }))
}

async fn send(State(app): App, body: Bytes) -> Response {
    let body = json_body(&body);
    let (to, subject, message) = (
        text(&body, "to"),
        text(&body, "subject"),
        text(&body, "message"),
    );
    let mut bad = Vec::new();
    if !to.is_some_and(is_email) {
        bad.push("to");
    }
    if !subject.is_some_and(|s| is_line(s, 200)) {
        bad.push("subject");
    }
    if !message.is_some_and(|m| is_text(m, 5000)) {
        bad.push("message");
    }
    let (Some(to), Some(subject), Some(message), true) = (to, subject, message, bad.is_empty())
    else {
        return invalid(&bad);
    };

    let email = SendEmail::new(app.from.as_str(), to, subject)
        .with_html(format!("<p>{}</p>", escape_html(message)))
        .with_text(message)
        .with_tag("axum-send");
    match app.client.emails.send(email).await {
        Ok(sent) => accepted(&sent.message_id),
        Err(error) => failed("send", &error),
    }
}

async fn send_batch(State(app): App, body: Bytes) -> Response {
    let body = json_body(&body);
    let recipients: Vec<&str> = body
        .get("recipients")
        .and_then(Value::as_array)
        .map(|list| list.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let count = body["recipients"].as_array().map_or(0, Vec::len);
    if recipients.is_empty()
        || recipients.len() > 50
        || recipients.len() != count
        || !recipients.iter().all(|r| is_email(r))
    {
        return invalid(&["recipients"]);
    }

    let messages = recipients
        .iter()
        .map(|to| {
            SendEmail::new(app.from.as_str(), *to, "Your weekly summary")
                .with_text("Here is what happened this week.")
                .with_tag("axum-batch")
        })
        .collect();
    match app.client.emails.send_batch(messages).await {
        // The batch call succeeds even when some messages are refused: report each one.
        Ok(results) => {
            let results: Vec<Value> = recipients
                .iter()
                .zip(results)
                .map(|(to, result)| match result {
                    BatchResult::Sent(sent) => {
                        json!({ "to": to, "status": "sent", "id": sent.message_id })
                    }
                    BatchResult::Refused(refusal) => {
                        json!({ "to": to, "status": "refused", "code": refusal.error_code })
                    }
                })
                .collect();
            Json(json!({ "results": results })).into_response()
        }
        Err(error) => failed("send batch", &error),
    }
}

async fn send_attachment(State(app): App, body: Bytes) -> Response {
    let body = json_body(&body);
    let Some(to) = text(&body, "to").filter(|to| is_email(to)) else {
        return invalid(&["to"]);
    };
    let email = SendEmail::new(app.from.as_str(), to, "Your report")
        .with_text("The report is attached.")
        .with_attachment(
            Attachment::from_bytes("report.csv", "name,plan\nGrace Example,pro\n")
                .with_content_type("text/csv"),
        )
        .with_tag("axum-attachment");
    match app.client.emails.send(email).await {
        Ok(sent) => accepted(&sent.message_id),
        Err(error) => failed("send attachment", &error),
    }
}

async fn send_cid(State(app): App, body: Bytes) -> Response {
    let body = json_body(&body);
    let Some(to) = text(&body, "to").filter(|to| is_email(to)) else {
        return invalid(&["to"]);
    };
    let email = SendEmail::new(app.from.as_str(), to, "An inline image")
        .with_html(r#"<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">"#)
        .with_text("Our logo is shown in the HTML version of this message.")
        .with_attachment(
            Attachment::from_base64("logo.png", LOGO)
                .with_content_type("image/png")
                .with_content_id("logo"),
        )
        .with_tag("axum-cid");
    match app.client.emails.send(email).await {
        Ok(sent) => accepted(&sent.message_id),
        Err(error) => failed("send cid", &error),
    }
}

async fn send_unthreaded(State(app): App, body: Bytes) -> Response {
    let body = json_body(&body);
    let (to, subject, message) = (
        text(&body, "to"),
        text(&body, "subject"),
        text(&body, "message"),
    );
    let mut bad = Vec::new();
    if !to.is_some_and(is_email) {
        bad.push("to");
    }
    if !subject.is_some_and(|s| is_line(s, 200)) {
        bad.push("subject");
    }
    if !message.is_some_and(|m| is_text(m, 5000)) {
        bad.push("message");
    }
    let (Some(to), Some(subject), Some(message), true) = (to, subject, message, bad.is_empty())
    else {
        return invalid(&bad);
    };

    let email = SendEmail::new(app.from.as_str(), to, subject)
        .with_text(message)
        // A value that is new for every message keeps Gmail from grouping messages with the same subject.
        .with_header("X-Entity-Ref-ID", Uuid::new_v4().to_string())
        .with_tag("axum-unthreaded");
    match app.client.emails.send(email).await {
        Ok(sent) => accepted(&sent.message_id),
        Err(error) => failed("send unthreaded", &error),
    }
}

async fn domains(State(app): App) -> Response {
    match app.client.domains.list().await {
        Ok(domains) => {
            let domains: Vec<Value> = domains
                .iter()
                .map(|d| json!({ "domain": d.domain, "status": serde_json::to_value(&d.status).unwrap_or(Value::Null) }))
                .collect();
            Json(json!({ "domains": domains })).into_response()
        }
        Err(error) => failed("list domains", &error),
    }
}

async fn double_optin_subscribe(State(app): App, body: Bytes) -> Response {
    let body = json_body(&body);
    let name = text(&body, "name");
    let email = text(&body, "email").filter(|email| is_email(email));
    // A name that is present but not a short single line is refused too.
    let name_ok = body.get("name").is_none() || name.is_some_and(|n| is_line(n, 100));
    let (Some(email), true) = (email, name_ok) else {
        return invalid(&["email", "name"]);
    };

    let token = token::create(email, name, &app.optin_secret, config::ttl_seconds());
    let link = format!("{}/double-optin/confirm?token={token}", app.app_url);
    let message = SendEmail::new(app.from.as_str(), email, "Confirm your subscription")
        .with_html(format!(
            "<p>Hi {},</p><p><a href=\"{link}\">Confirm your subscription</a></p>",
            escape_html(name.unwrap_or("there"))
        ))
        .with_text(format!("Confirm your subscription: {link}"))
        .with_tag("axum-double-optin");
    match app.client.emails.send(message).await {
        // The same answer whether or not the address is already subscribed: the form leaks nothing.
        Ok(_) => (
            StatusCode::ACCEPTED,
            Json(json!({ "status": "confirmation_sent" })),
        )
            .into_response(),
        Err(error) => failed("send confirmation", &error),
    }
}

// The link in the email opens this page. It only shows a button: a mail scanner that prefetches links
// would otherwise subscribe people who never clicked.
async fn double_optin_page(State(app): App, RawQuery(query): RawQuery) -> Response {
    let token = query_value(query, "token").unwrap_or_default();
    if token::read(&token, &app.optin_secret).is_none() {
        return html(StatusCode::BAD_REQUEST, EXPIRED.to_owned());
    }
    html(
        StatusCode::OK,
        format!(
            "<form method=\"post\" action=\"/double-optin/confirm\"><input type=\"hidden\" name=\"token\" value=\"{}\"><button>Confirm my subscription</button></form>",
            escape_html(&token)
        ),
    )
}

async fn double_optin_confirm(State(app): App, body: Bytes) -> Response {
    let token = form_urlencoded::parse(&body)
        .find(|(name, _)| name == "token")
        .map(|(_, value)| value.into_owned());
    let Some(payload) = token.and_then(|token| token::read(&token, &app.optin_secret)) else {
        return html(StatusCode::BAD_REQUEST, EXPIRED.to_owned());
    };

    let mut contact = ContactUpsert::new(&payload.email)
        // The consent statement records how this person agreed. It is kept with the contact.
        .with_consent_statement(format!(
            "Confirmed by email link on {}",
            chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
        ))
        .with_tags(["double-opt-in"]);
    if let Some(name) = &payload.name {
        contact = contact.with_name(name);
    }
    match app.client.contacts.upsert(contact).await {
        Ok(_) => html(
            StatusCode::OK,
            "<p>You are subscribed. Thank you.</p>".to_owned(),
        ),
        Err(error) => failed("subscribe", &error),
    }
}

async fn contacts_add(State(app): App, body: Bytes) -> Response {
    let body = json_body(&body);
    let email = text(&body, "email").filter(|email| is_email(email));
    let name = text(&body, "name");
    let name_ok = body.get("name").is_none() || name.is_some_and(|n| is_line(n, 100));
    // Only add someone who agreed: the form must say so, and the statement says how.
    let (Some(email), true, true) = (email, name_ok, body["consent"] == Value::Bool(true)) else {
        return invalid(&["email", "name", "consent"]);
    };

    let mut contact = ContactUpsert::new(email)
        .with_consent_statement("Ticked the newsletter box on the sign-up form")
        .with_tags(["newsletter"]);
    if let Some(name) = name {
        contact = contact.with_name(name);
    }
    match app.client.contacts.upsert(contact).await {
        Ok(result) => {
            let status = if result.created {
                StatusCode::CREATED
            } else {
                StatusCode::OK
            };
            let body = json!({ "id": result.contact.id, "status": serde_json::to_value(&result.contact.status).unwrap_or(Value::Null) });
            (status, Json(body)).into_response()
        }
        Err(error) => failed("add contact", &error),
    }
}

async fn contacts_find(State(app): App, RawQuery(query): RawQuery) -> Response {
    let Some(email) = query_value(query, "email").filter(|email| is_email(email)) else {
        return invalid(&["email"]);
    };
    match app
        .client
        .contacts
        .list(ListContacts::new().with_email(email))
        .await
    {
        Ok(page) => {
            let contacts: Vec<Value> = page
                .contacts
                .iter()
                .map(|c| json!({ "id": c.id, "status": serde_json::to_value(&c.status).unwrap_or(Value::Null), "tags": c.tags }))
                .collect();
            Json(json!({ "contacts": contacts })).into_response()
        }
        Err(error) => failed("find contact", &error),
    }
}

async fn webhook(State(app): App, headers: HeaderMap, body: Bytes) -> StatusCode {
    // Bytes is the raw body: the signature covers exactly these bytes.
    let signature = headers
        .get("prawnwire-signature")
        .and_then(|value| value.to_str().ok());
    StatusCode::from_u16(app.inbound.handle(&body, signature).await)
        .unwrap_or(StatusCode::INTERNAL_SERVER_ERROR)
}

#[tokio::main]
async fn main() {
    config::load_env();
    let client = config::client();
    let state = Arc::new(AppState {
        inbound: Inbound::new(client.clone(), config::required("PRAWNWIRE_WEBHOOK_SECRET")),
        client,
        from: config::required("EMAIL_FROM"),
        app_url: config::required("APP_URL"),
        optin_secret: config::required("DOUBLE_OPTIN_SECRET"),
    });

    let app = Router::new()
        .route("/health", get(health))
        .route("/send", post(send))
        .route("/send-batch", post(send_batch))
        .route("/send-attachment", post(send_attachment))
        .route("/send-cid", post(send_cid))
        .route("/send-unthreaded", post(send_unthreaded))
        .route("/domains", get(domains))
        .route("/double-optin/subscribe", post(double_optin_subscribe))
        .route(
            "/double-optin/confirm",
            get(double_optin_page).post(double_optin_confirm),
        )
        .route("/contacts", get(contacts_find).post(contacts_add))
        .route("/webhooks/prawnwire", post(webhook))
        .layer(DefaultBodyLimit::max(1_000_000))
        .with_state(state);

    let port = std::env::var("PORT").unwrap_or_else(|_| "3000".to_owned());
    let listener = tokio::net::TcpListener::bind(format!("127.0.0.1:{port}"))
        .await
        .expect("the port is free");
    println!("Listening on http://localhost:{port}");
    axum::serve(listener, app).await.expect("the server runs");
}
