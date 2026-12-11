# Prawnwire Elixir examples

Small scripts and servers that use the [Prawnwire Elixir client](https://github.com/prawnwire/prawnwire-elixir)
(Hex package `prawnwire`, version 0.1.0). You need Elixir 1.15 or newer and a Prawnwire API key.

| Folder | Contents |
|---|---|
| `examples/` | The plain examples, one script each. `lib/examples/` holds the few helpers they share. |
| `phoenix_app/` | A Phoenix app with a send route and a webhook route. It is its own Mix project. |
| `e2e/` | The test program that `test.sh` runs. |

## Setup

Use a `pw_test_` key to try things out: it runs every check a live key does, answers like a real send, and delivers nothing.

```sh
cp .env.example .env     # then fill it in
set -a; . ./.env; set +a # Elixir does not read .env itself: load it into your shell
mix deps.get
```

`.env.example` lists every variable and what it is for.

## The examples

Run one from this folder with `mix run examples/<name>.exs`:

| Script | What it shows |
|---|---|
| `basic_send.exs` | One message with text and HTML bodies and a tag. |
| `batch_send.exs` | `Emails.send_batch/2` with three messages, one of which the API refuses. It reads every result by position and keeps the refused ones apart, because the call itself succeeds and the accepted messages must not be sent twice. |
| `attachments.exs` | A file from raw bytes (`:data`) and a file whose content is already base64 (`:content`). |
| `cid_attachments.exs` | An inline image: an attachment with a `:content_id`, shown by `<img src="cid:logo">`. |
| `domains.exs` | Lists your domains and their verification status. |
| `prevent_threading.exs` | Two messages with the same subject, each with a unique `X-Entity-Ref-ID` header, so Gmail keeps them as separate conversations. |
| `double_opt_in.exs` | A server (Plug and Bandit). `POST /subscribe` emails a confirmation link; the link carries an HMAC signed token that expires. `GET /confirm` checks it and adds the contact with a consent statement. |
| `inbound.exs` | A server for an agent mailbox. `POST /webhook` verifies `Prawnwire-Signature` on the raw body, handles `agent.message.received` by reading the message by id and replying in its thread. |
| `newsletter_contacts.exs` | Adds a contact with a consent statement, adds and removes a tag, lists contacts and lists. Needs Newsletters turned on. |

The two servers listen on `PORT` (3000 by default) and print `listening on :<port>`.

## The Phoenix app

```sh
cd phoenix_app
mix deps.get
mix run --no-halt     # port 4000, or PORT

curl -X POST localhost:4000/send -H 'Content-Type: application/json' \
  -d '{"to":"grace@example.org","subject":"Hello","text":"Hi there"}'
```

It reads its settings from the environment (`PRAWNWIRE_API_KEY`, `EMAIL_FROM`, `PRAWNWIRE_WEBHOOK_SECRET`, and optionally
`PRAWNWIRE_BASE_URL` and `PORT`) in `config/runtime.exs`, and stops at startup when one is missing.

### Notes on the servers

- `POST /send` checks its input before it calls the API: one plain address in `to`, a one line
  subject of up to 200 characters, a text of up to 10000 bytes, no unknown fields, a body of at most
  1 MB. A refusal from Prawnwire is logged by status and code and answered with a
  generic 502; the caller never sees the API's message or any key. Errors raised before the controller
  (malformed JSON, a body that is too large) become a status line through `ErrorJSON`, never the exception.
- `POST /webhook` verifies the signature on the raw bytes. `Plug.Parsers` runs first and would change them, so the
  endpoint gives it a `:body_reader` (`CacheBodyReader`) that keeps the bytes in `conn.assigns`. A wrong, missing or
  stale signature is a 401.
- `double_opt_in.exs` keeps no state. Its token is `<email>.<expiry>.<hmac>`; change any part and it is refused.
  Some mail scanners open every link in a message, so for a real product have `GET /confirm`
  show a button that posts, and add rate limiting or a captcha to `/subscribe`. Set `APP_URL` in production.
- `inbound.exs` answers within the 10 seconds Prawnwire waits. For slow work, answer 200 and queue it.

## Not included

Prawnwire has no scheduled sends, templates, segments, automations or metrics, so there are no examples for them.

## Tests

```sh
./test.sh
```

`test.sh` needs Docker. It runs in an `elixir:1.17` container (limited to 3 CPUs), where it copies this folder and the SDK from
`../../prawnwire-elixir`, points the `{:prawnwire, "~> 0.1.0"}` dependency of the copy at the SDK copy, compiles all three projects with
warnings as errors, and runs `e2e/`. That program starts a mock of the Prawnwire API, runs every example and every Phoenix route
against it, and fails unless each request was the expected one: the method, path, key, and the fields that matter. It also sends webhooks
with a good signature and with bad ones. It makes no network call to Prawnwire and uses no real key. Hex packages are kept in the named volumes
`prawnwire-examples-elixir-hex` and `prawnwire-examples-elixir-mix`; nothing is left running.
