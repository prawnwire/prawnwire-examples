# Prawnwire .NET examples

Small programs that use the [Prawnwire .NET client](https://github.com/prawnwire/prawnwire-dotnet)
(NuGet package `Prawnwire`, version 0.1.0). You need the .NET 8 SDK and a Prawnwire API key.

| Project | Contents |
|---|---|
| `Examples` | The plain examples, one class each, and two small servers (`double-opt-in`, `inbound`). |
| `MinimalApi` | An ASP.NET Core minimal API with a send route and a webhook route. |
| `MvcApp` | An ASP.NET Core MVC app (controllers) with the same two routes. |
| `Shared` | What the two apps share (validation, the SDK calls, the signature check) and the environment helpers. |
| `E2E` | The test program that `test.sh` runs. |

## Setup

Use a `pw_test_` key to try things out: it runs every check a live key does, answers like a real send, and delivers nothing.

```sh
cp .env.example .env     # then fill it in
set -a; . ./.env; set +a # .NET does not read .env itself: load it into your shell
dotnet build Examples.sln
```

`.env.example` lists every variable and what it is for.

## The examples

Run one from this folder with `dotnet run --project Examples -- <name>`:

| Name | What it shows |
|---|---|
| `basic-send` | One message with text and HTML bodies and a tag. |
| `batch-send` | `SendBatchAsync` with three messages, one of which the API refuses. It reads every result by position and keeps the refused ones apart, because the call itself succeeds and the accepted messages must not be sent twice. |
| `attachments` | A file from raw bytes and a file whose content is already base64. |
| `cid-attachments` | An inline image: an attachment with a `ContentId`, shown by `<img src="cid:logo">`. |
| `domains` | Lists your domains and their verification status. |
| `prevent-threading` | Two messages with the same subject, each with a unique `X-Entity-Ref-ID` header, so Gmail keeps them as separate conversations. |
| `double-opt-in` | A server. `POST /subscribe` emails a confirmation link; the link carries an HMAC signed token that expires. `GET /confirm` checks it and adds the contact with a consent statement. |
| `inbound` | A server for an agent mailbox. `POST /webhook` verifies `Prawnwire-Signature` on the raw body, handles `agent.message.received` by reading the message by id and replying in its thread. |
| `newsletter-contacts` | Adds a contact with a consent statement, adds and removes a tag, lists contacts and lists. Needs Newsletters turned on. |

The apps:

```sh
dotnet run --project MinimalApi
dotnet run --project MvcApp

curl -X POST localhost:3000/send -H 'Content-Type: application/json' \
  -d '{"to":"grace@example.org","subject":"Hello","text":"Hi there"}'
```

The servers listen on `PORT` (3000 by default) and print `listening on :<port>`.

### Notes on the servers

- `/send` checks its input before it calls the API: one plain address in `to`, a one line
  subject of up to 200 characters, a text of up to 10000 bytes, no unknown fields, a body of at most
  1 MiB. A refusal from Prawnwire is logged by status and code and answered with a
  generic 502; the caller never sees the API's message or any key.
- `/webhook` reads the raw bytes and calls `PrawnwireWebhook.VerifySignature` before it parses them.
  A wrong, missing or stale signature is a 401. Do not let a model binder read the body first:
  the signature covers the exact bytes.
- The apps get their client from `AddPrawnwire` and take it as a constructor argument, as the SDK README shows.
- `double-opt-in` keeps no state. Its token is `<email>.<expiry>.<hmac>`; change any part and it is refused.
  Some mail scanners open every link in a message, so for a real product have `GET /confirm`
  show a button that posts, and add rate limiting or a captcha to `/subscribe`. Set `APP_URL` in production.
- `inbound` answers within the 10 seconds Prawnwire waits. For slow work, answer 200 and queue it.

## Not included

Prawnwire has no scheduled sends, templates, segments, automations or metrics, so there are no examples for them.

## Tests

```sh
./test.sh
```

`test.sh` needs Docker. It packs the SDK from `../../prawnwire-dotnet` inside a `mcr.microsoft.com/dotnet/sdk:8.0` container (limited to 3 CPUs)
and makes that package the source of `Prawnwire` 0.1.0 for a copy of this folder (through a `nuget.config` that only exists in the
container). It builds the solution and runs `E2E`: a program that starts a mock of the Prawnwire API, runs every example and every app
route against it, and fails unless each request was the expected one: the method, path, key, and the fields that matter. It also sends webhooks with a good signature
and with bad ones. It makes no network call to Prawnwire and uses no real key. The NuGet cache is kept in the named volume
`prawnwire-examples-dotnet-nuget`; nothing is left running.
