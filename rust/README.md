# Rust and Prawnwire examples

Examples for sending email with [Prawnwire](https://prawnwire.com) from Rust: one small program for each thing the
API does (cargo examples), and an [Axum](https://github.com/tokio-rs/axum) app with a route for each one. They use the
official [`prawnwire`](https://crates.io/crates/prawnwire) crate (`0.1`).

## What you need

- Rust 1.88 or newer
- A Prawnwire account and an API key from the console. A key with the `email:send` scope covers most examples; the
  domains example needs `domains:read`, the contact examples need `contacts:write` and `contacts:read` (and Newsletters
  turned on for the organization), the inbound example needs `agent_mailboxes`.
- A verified sending domain. Use an address on it as `EMAIL_FROM`.

## Setup

```bash
cp .env.example .env   # then edit .env
```

`.env` is read when a program starts. Variables that are already set in the environment win.
Test keys (`pw_test_...`) run every check of a live key, answer like a real send and queue nothing.

## Example programs

Each example is short enough to read in one screen.

| Example | Shows | Run |
| --- | --- | --- |
| `basic_send` | One message with HTML and text | `cargo run --example basic_send` |
| `batch_send` | Up to 500 messages in one request, and what to do when some are refused | `cargo run --example batch_send -- [address ...]` |
| `with_attachments` | Files from memory and from disk | `cargo run --example with_attachments` |
| `with_cid_attachments` | An inline image referenced as `cid:logo` | `cargo run --example with_cid_attachments` |
| `domains` | List the organization's domains | `cargo run --example domains` |
| `prevent_threading` | A unique `X-Entity-Ref-ID` header so Gmail does not group messages | `cargo run --example prevent_threading` |
| `double_optin_subscribe` | Email a confirmation link with a signed, expiring token | `cargo run --example double_optin_subscribe -- grace@example.org "Grace Example"` |
| `double_optin_confirm` | Check the token and add the contact with a consent statement | `cargo run --example double_optin_confirm -- <token>` |
| `inbound` | A server for the `agent.message.received` webhook: verify, read the message, reply in thread | `cargo run --example inbound` |
| `newsletter_contacts` | Create a contact with a consent statement, then look it up by email | `cargo run --example newsletter_contacts -- [address]` |
| `with_template` | Send a message with a template and its values (`--create` makes the `receipt` template first) | `cargo run --example with_template -- [--create]` |
| `events` | Record an event for a contact, with an idempotency key | `cargo run --example events -- [address]` |

The batch example ends its default recipient list with an address that is not valid, so you can see a refusal.
The call itself succeeds: match each result on `BatchResult::Sent` or `BatchResult::Refused`.

## The Axum app

```bash
cargo run --bin axum_app   # http://localhost:3000
```

| Route | Does |
| --- | --- |
| `GET /health` | Health check |
| `POST /send` | `{ "to", "subject", "message" }`: one message |
| `POST /send-batch` | `{ "recipients": [...] }`: one result per recipient, `sent` or `refused` |
| `POST /send-attachment` | `{ "to" }`: a message with a CSV attached |
| `POST /send-cid` | `{ "to" }`: a message with an inline image |
| `POST /send-unthreaded` | `{ "to", "subject", "message" }`: a message with its own `X-Entity-Ref-ID` |
| `GET /domains` | The organization's domains |
| `POST /double-optin/subscribe` | `{ "email", "name" }`: email a confirmation link |
| `GET /double-optin/confirm?token=` | A page with a button (so a mail scanner that opens the link subscribes nobody) |
| `POST /double-optin/confirm` | The button's form: adds the contact |
| `POST /webhooks/prawnwire` | The `agent.message.received` webhook |
| `POST /contacts` | `{ "email", "name", "consent": true }`: add a newsletter contact |
| `GET /contacts?email=` | Look a contact up |

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to": "grace@example.org", "subject": "Hello", "message": "Hi from the example app"}'

curl -X POST http://localhost:3000/send-batch \
  -H "Content-Type: application/json" \
  -d '{"recipients": ["grace@example.org", "linus@example.org"]}'
```

Every route checks its input and answers `400` with the names of the fields that are wrong. The app reads request bodies
as bytes and parses them itself, so a malformed body never gets the parser's message echoed back. When Prawnwire refuses
a request the route answers `502` with a fixed error name. The API's message and your key are never sent to the caller;
the server log has the status and code only. The app listens on `127.0.0.1`: put a reverse proxy in front of it, or
change the address in `axum_app/src/main.rs`.

## Inbound mail

Create a mailbox for an agent (`client.agent_mailboxes.create`), then an endpoint that Prawnwire posts to:

```rust
let endpoint = client
    .agent_webhooks
    .create(CreateWebhook::new(
        "https://your-app.example.com/webhooks/prawnwire",
        [WebhookEvent::MessageReceived],
    ))
    .await?;
println!("{}", endpoint.secret); // whsec_..., shown once: this is PRAWNWIRE_WEBHOOK_SECRET
```

`src/inbound.rs` does the work for both the app route and the `inbound` example. The `Bytes` extractor gives the raw
body, and:

1. `webhooks::verify_signature` checks `Prawnwire-Signature` against the **raw** body. Parsing the JSON first and
   serializing it again changes the bytes and breaks the signature. A bad signature gets `400` and no API call.
2. Other events, and events it has already answered (an event id is stable across retries), are ignored.
3. `agent_mailboxes.messages.get` reads the message by id. The webhook carries a pointer, not the text.
4. Mail the mailbox sent itself is skipped, so two agents never answer each other forever.
5. `agent_mailboxes.messages.send` with `OutgoingMessage::reply` answers in the thread.
6. It answers `204`. When a Prawnwire call fails it answers `500`, and Prawnwire delivers the event again.

## Double opt-in

`POST /double-optin/subscribe` emails a link that holds a token: the address, the name and an expiry, signed with
HMAC SHA-256 using `DOUBLE_OPTIN_SECRET` (`src/token.rs`). Nothing is stored. Opening the link shows a button;
pressing it checks the signature (in constant time) and the expiry, then calls `contacts.upsert` with a consent
statement that records how the person agreed. A link older than `OPTIN_TTL_SECONDS` (default one hour), or one that
was changed, is refused.

## Layout

```
rust/
  .env.example
  Cargo.toml
  test.sh                  builds in Docker and runs everything against a local mock
  test/                    the mock and the checks
  examples/                the example programs
  axum_app/src/main.rs     the Axum app
  src/                     settings, input checks, the link token, the inbound handler
```

## Tests

```bash
./test.sh
```

It needs Docker and Node 22. In a `rust:1` container (3 CPUs, the `prawnwire-cargo` volume as the registry cache) it
patches the crate to the local SDK, checks formatting and lints with rustfmt and clippy, and builds every example and the app. Then it
starts a small local mock of the Prawnwire API on the host (no network call to Prawnwire, no real key), runs every
program and every route against it, and fails unless each request the mock saw was the expected one. That includes a
webhook with a good and a bad signature. It leaves no container, process or build output behind.

## What Prawnwire does not have

These examples leave out scheduled sends, templates, segments, automations and metrics, because the Prawnwire API has
none of them. Newsletter contacts take the place of segments: see `contacts`, `lists`, `fields` and `tags` in the crate.
