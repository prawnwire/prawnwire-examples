# Next.js and Prawnwire examples

Examples for sending email with [Prawnwire](https://prawnwire.com) from [Next.js](https://nextjs.org) (App Router):
a route handler for each thing the API does, and a [React Email](https://react.email) template rendered to HTML on
the server. Rendering is local, so Prawnwire only receives the finished message.

## What you need

- Node.js 22 or newer
- A Prawnwire account and an API key from the console. A key with the `email:send` scope covers most routes; the
  domains route needs `domains:read`, the contact routes need `contacts:write` and `contacts:read` (and Newsletters
  turned on for the organization), the inbound webhook needs `agent_mailboxes`.
- A verified sending domain. Use an address on it as `EMAIL_FROM`.

The Prawnwire SDK is `prawnwire` on npm (`^0.4.0`).

## Setup

```bash
cd typescript   # or javascript
npm install
cp ../.env.example .env.local   # then edit .env.local
npm run dev
```

The app is on http://localhost:3000. Next.js reads `.env.local` itself. The API key is only read in route handlers
and server components; `src/lib/config.ts` imports `server-only`, so the build fails if a client component ever
imports it. Test keys (`pw_test_...`) run every check of a live key, answer like a real send and queue nothing.

## Routes

All routes live in `src/app/api`.

| Route | Does |
| --- | --- |
| `GET /api/health` | Health check |
| `POST /api/send` | `{ "to", "subject", "message" }`: one message |
| `POST /api/send-batch` | `{ "recipients": [...] }`: one result per recipient, `sent` or `refused` |
| `POST /api/send-template` | `{ "to", "name", "receiptId" }`: sends the `receipt` template with `name` and `receipt_id` filled in |
| `POST /api/events` | `{ "email", "plan" }`: records a `plan_upgraded` event for the contact |
| `POST /api/send-attachment` | `{ "to" }`: a message with a CSV attached |
| `POST /api/send-cid` | `{ "to" }`: a message with an inline image (`cid:logo`) |
| `POST /api/send-unthreaded` | `{ "to", "subject", "message" }`: a message with its own `X-Entity-Ref-ID`, so Gmail does not group it |
| `POST /api/send-welcome` | `{ "to", "name" }`: a React Email template (`src/emails/welcome.tsx`) rendered to HTML and text |
| `GET /api/domains` | The organization's domains |
| `POST /api/double-optin/subscribe` | `{ "email", "name" }`: email a confirmation link |
| `POST /api/double-optin/confirm` | The form on the confirmation page: adds the contact |
| `POST /api/webhooks/prawnwire` | The `agent.message.received` webhook |
| `POST /api/contacts` | `{ "email", "name", "consent": true }`: add a newsletter contact |
| `GET /api/contacts?email=` | Look a contact up |

The page `/double-optin/confirm?token=` is where the link in the confirmation email points.

```bash
curl -X POST http://localhost:3000/api/send \
  -H "Content-Type: application/json" \
  -d '{"to": "grace@example.org", "subject": "Hello", "message": "Hi from the example app"}'

curl -X POST http://localhost:3000/api/send-batch \
  -H "Content-Type: application/json" \
  -d '{"recipients": ["grace@example.org", "linus@example.org"]}'
```

Every route checks its input and answers `400` with the names of the fields that are wrong. When Prawnwire refuses a
request the route answers `502` with a fixed error name. The API's message and your key are never sent to the caller;
the server log has the status and code only.

## Inbound mail

Create a mailbox for an agent (`prawnwire.agentMailboxes.create`), then an endpoint that Prawnwire posts to:

```ts
const endpoint = await prawnwire().agentWebhooks.create({
  url: "https://your-app.example.com/api/webhooks/prawnwire",
  events: ["agent.message.received"],
});
console.log(endpoint.secret); // whsec_..., shown once: this is PRAWNWIRE_WEBHOOK_SECRET
```

The route reads the body with `request.text()` and `src/lib/inbound.ts` does the rest:

1. Check `Prawnwire-Signature` against the **raw** body with `webhooks.verifySignature`. Parsing the JSON first and
   serializing it again changes the bytes and breaks the signature. A bad signature gets `400` and no API call.
2. Ignore other events and events it has already answered (an event id is stable across retries).
3. Read the message by id with `agentMailboxes.messages.get`. The webhook carries a pointer, not the text.
4. Skip mail the mailbox sent itself, so two agents never answer each other forever.
5. Reply in the thread with `agentMailboxes.messages.send` and `replyToMessageId`.
6. Answer `204`. When a Prawnwire call fails it answers `500`, and Prawnwire delivers the event again.

The answered event ids live in memory. Use a shared store (a table, Redis) when more than one server runs.

## Double opt-in

`POST /api/double-optin/subscribe` emails a link that holds a token: the address, the name and an expiry, signed with
HMAC SHA-256 using `DOUBLE_OPTIN_SECRET`. Nothing is stored. Opening the link shows a page with a button, so a mail
scanner that prefetches links subscribes nobody. Pressing the button posts the token to `/api/double-optin/confirm`,
which checks the signature (in constant time) and the expiry, then calls `contacts.upsert` with a consent statement
that records how the person agreed. A link older than `OPTIN_TTL_SECONDS` (default one hour), or one that was changed,
is refused.

## Layout

```
nextjs/
  .env.example
  test.sh                       runs everything against a local mock
  test/                         the mock and the checks
  typescript/
    src/app/api/                the route handlers
    src/app/double-optin/       the confirmation page
    src/emails/                 React Email templates
    src/lib/                    client, input checks, the link token, the inbound handler
  javascript/                   the same, without types
```

## Tests

```bash
./test.sh
```

It packs the local SDK from a temporary copy, installs both variants in a temporary folder, type checks and builds
them (the TypeScript one also with `tsc`), starts the built app and a small local mock of the Prawnwire API (no network
call to Prawnwire, no real key), calls every route and fails unless each request the mock saw was the expected one.
That includes a webhook with a good and a bad signature. It leaves no process, `node_modules` or `.next` behind.

## What Prawnwire does not have

These examples leave out scheduled sends, templates, segments, automations and metrics, because the Prawnwire API has
none of them. The React Email template is rendered by this app, not stored at Prawnwire. Newsletter contacts take the
place of segments: see `contacts`, `lists`, `fields` and `tags` in the SDK.
