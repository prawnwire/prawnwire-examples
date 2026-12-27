# Hono and Prawnwire examples

Examples for sending email with [Prawnwire](https://prawnwire.com) from Node.js and [Hono](https://hono.dev): standalone scripts, and an app with a route for each one. Hono runs on Node here (through `@hono/node-server`); the route code uses only web standard requests, so it moves to other runtimes unchanged.

## What you need

- Node.js 22 or newer
- A Prawnwire account and an API key from the console. A key with the `email:send` scope covers most examples; the
  domains example needs `domains:read`, the contact examples need `contacts:write` and `contacts:read` (and Newsletters
  turned on for the organization), the inbound example needs `agent_mailboxes`.
- A verified sending domain. Use an address on it as `EMAIL_FROM`.

The Prawnwire SDK is `prawnwire` on npm (`^0.4.0`).

## Setup

```bash
cd typescript   # or javascript
npm install
cp ../.env.example .env   # then edit .env
```

`.env` is read when a script or the app starts. Variables that are already set in the environment win.
Test keys (`pw_test_...`) run every check of a live key, answer like a real send and queue nothing.

## Example scripts

Each script is short enough to read in one screen. Run them from the `typescript` or `javascript` folder.

| Example | Shows | Run (TypeScript) |
| --- | --- | --- |
| `basic-send` | One message with HTML and text | `npx tsx examples/basic-send.ts` |
| `batch-send` | Up to 500 messages in one request, and what to do when some are refused | `npx tsx examples/batch-send.ts [address ...]` |
| `with-attachments` | Files from memory and from disk | `npx tsx examples/with-attachments.ts` |
| `with-cid-attachments` | An inline image referenced as `cid:logo` | `npx tsx examples/with-cid-attachments.ts` |
| `domains` | List the organization's domains | `npx tsx examples/domains.ts` |
| `prevent-threading` | A unique `X-Entity-Ref-ID` header so Gmail does not group messages | `npx tsx examples/prevent-threading.ts` |
| `double-optin-subscribe` | Email a confirmation link with a signed, expiring token | `npx tsx examples/double-optin-subscribe.ts grace@example.org "Grace Example"` |
| `double-optin-confirm` | Check the token and add the contact with a consent statement | `npx tsx examples/double-optin-confirm.ts <token>` |
| `inbound` | A server for the `agent.message.received` webhook: verify, read the message, reply in thread | `npx tsx examples/inbound.ts` |
| `newsletter-contacts` | Create a contact with a consent statement, then look it up by email | `npx tsx examples/newsletter-contacts.ts [address]` |
| `with-template` | Send a message with a template and its values (`--create` makes the `receipt` template first) | `npx tsx examples/with-template.ts [--create]` |
| `events` | Record an event for a contact, with an idempotency key | `npx tsx examples/events.ts [address]` |

In the JavaScript folder use `node examples/<name>.js`.

The batch example ends its default recipient list with an address that is not valid, so you can see a refusal.
The call itself succeeds: look at `result.ok` for each message.

## The app

```bash
cd typescript && npm run dev   # TypeScript
cd javascript && npm run dev   # JavaScript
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

Every route checks its input and answers `400` with the names of the fields that are wrong. When Prawnwire refuses a
request the route answers `502` with a fixed error name. The API's message and your key are never sent to the caller;
the server log has the status and code only.

## Inbound mail

Create a mailbox for an agent (`prawnwire.agentMailboxes.create`), then an endpoint that Prawnwire posts to:

```ts
const endpoint = await prawnwire.agentWebhooks.create({
  url: "https://your-app.example.com/webhooks/prawnwire",
  events: ["agent.message.received"],
});
console.log(endpoint.secret); // whsec_..., shown once: this is PRAWNWIRE_WEBHOOK_SECRET
```

`src/lib/inbound.ts` does the work for both the app route and the `inbound` script:

1. Check `Prawnwire-Signature` against the **raw** body with `webhooks.verifySignature`. Parsing the JSON first and
   serializing it again changes the bytes and breaks the signature. A bad signature gets `400` and no API call.
2. Ignore other events and events it has already answered (an event id is stable across retries).
3. Read the message by id with `agentMailboxes.messages.get`. The webhook carries a pointer, not the text.
4. Skip mail the mailbox sent itself, so two agents never answer each other forever.
5. Reply in the thread with `agentMailboxes.messages.send` and `replyToMessageId`.
6. Answer `204`. When a Prawnwire call fails it answers `500`, and Prawnwire delivers the event again.

## Double opt-in

`POST /double-optin/subscribe` emails a link that holds a token: the address, the name and an expiry, signed with
HMAC SHA-256 using `DOUBLE_OPTIN_SECRET`. Nothing is stored. Opening the link shows a button; pressing it checks the
signature (in constant time) and the expiry, then calls `contacts.upsert` with a consent statement that records how the
person agreed. A link older than `OPTIN_TTL_SECONDS` (default one hour), or one that was changed, is refused.

## Layout

```
hono/
  .env.example
  test.sh                  runs everything against a local mock
  test/                    the mock and the checks
  typescript/
    examples/              the example scripts
    src/index.ts           the Hono app
    src/lib/               settings, input checks, the link token, the inbound handler
  javascript/              the same, without types
```

## Tests

```bash
./test.sh
```

It packs the local SDK from a temporary copy, installs both variants in a temporary folder, type checks and builds the
TypeScript one, starts a small local mock of the Prawnwire API (no network call to Prawnwire, no real key), runs every
example script and every route against it, and fails unless each request the mock saw was the expected one. That
includes a webhook with a good and a bad signature. It leaves no process and no `node_modules` behind.

## What Prawnwire does not have

These examples leave out scheduled sends, templates, segments, automations and metrics, because the Prawnwire API has
none of them. Newsletter contacts take the place of segments: see `contacts`, `lists`, `fields` and `tags` in the SDK.
