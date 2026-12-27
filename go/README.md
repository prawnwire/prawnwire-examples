# Prawnwire Go examples

Small programs that use the [Prawnwire Go client](https://github.com/prawnwire/prawnwire-go) (`github.com/prawnwire/prawnwire-go`, version 0.1.0).
Each folder is one `package main`, so you can read it top to bottom.

## Setup

You need Go 1.22 or newer and a Prawnwire API key.

```sh
cp .env.example .env     # then fill it in
go mod tidy              # fetches the dependencies and writes go.sum
```

The programs read `.env` from the folder you run them in. Variables you already
exported win over the file. `.env.example` lists every variable and what it is for.
Use a `pw_test_` key to try things out: it runs every check a live key does,
answers like a real send, and delivers nothing.

## The examples

Run one from this folder with `go run ./<folder>`.

| Folder | What it shows |
|---|---|
| `basic_send` | One message with text and HTML bodies and a tag. |
| `batch_send` | `SendBatch` with three messages, one of which the API refuses. It reads every result by position and keeps the refused ones apart, because the call itself succeeds and the accepted messages must not be sent twice. |
| `attachments` | A file from raw bytes and a file whose content is already base64. |
| `cid_attachments` | An inline image: an attachment with a `ContentID`, shown by `<img src="cid:logo">`. |
| `domains` | Lists your domains and their verification status. |
| `prevent_threading` | Two messages with the same subject, each with a unique `X-Entity-Ref-ID` header, so Gmail keeps them as separate conversations. |
| `double_opt_in` | A server. `POST /subscribe` emails a confirmation link; the link carries an HMAC signed token that expires. `GET /confirm` checks it and adds the contact with a consent statement. |
| `inbound` | A server for an agent mailbox. `POST /webhook` verifies `Prawnwire-Signature` on the raw body, handles `agent.message.received` by reading the message by id and replying in its thread. |
| `newsletter_contacts` | Adds a contact with a consent statement, adds and removes a tag, lists contacts and lists. Needs Newsletters turned on. |
| `with_template` | Sends a message with a template and its values. `--create` makes the `receipt` template first. |
| `events` | Records an event for a contact, with an idempotency key. Needs Newsletters turned on. |
| `chi_app` | A [chi](https://github.com/go-chi/chi) app: `POST /send` and `POST /webhook`. |
| `gin_app` | A [gin](https://github.com/gin-gonic/gin) app: `POST /send` and `POST /webhook`. |

The servers listen on `PORT` (3000 by default) and print `listening on <address>`.

```sh
go run ./chi_app
curl -X POST localhost:3000/send -H 'Content-Type: application/json' \
  -d '{"to":"grace@example.org","subject":"Hello","text":"Hi there"}'
```

### Notes on the servers

- `/send` checks its input before it calls the API: one plain address in `to`, a one line
  subject of up to 200 characters, a text of up to 10000 bytes, no unknown fields, a body of at most
  1 MiB. A refusal from Prawnwire is logged by status and code and answered with a
  generic 502; the caller never sees the API's message or any key.
- `/webhook` reads the raw bytes and calls `VerifyWebhookSignature` before it parses them.
  A wrong, missing or stale signature is a 401. Never run the secret check on a
  re-encoded body.
- `double_opt_in` keeps no state. Its token is `<email>.<expiry>.<hmac>`; change any part and it is refused.
  Some mail scanners open every link in a message, so for a real product have `GET /confirm`
  show a button that posts, and add rate limiting or a captcha to `/subscribe`.
- `inbound` answers within the 10 seconds Prawnwire waits. For slow work, answer 200 and queue it.

## Not included

Prawnwire has no scheduled sends, templates, segments, automations or metrics, so there are no examples for them.

## Tests

```sh
./test.sh
```

`test.sh` needs Docker. It copies this folder into a `golang:1.24` container (limited to 3 CPUs), points the SDK dependency at the local
`../../prawnwire-go` checkout, builds everything, and runs `e2e/`. That program starts a mock of the Prawnwire API,
runs every example and every app route against it, and fails unless each request was the expected one: the method, path,
key, and the fields that matter. It also sends webhooks with a good signature and with bad ones. It makes no network call to Prawnwire and uses no
real key. Go modules and the build cache are kept in the named volumes `prawnwire-examples-go-mod` and
`prawnwire-examples-go-build`; nothing is left running.
