# Prawnwire Java examples

Small programs that use the [Prawnwire Java client](https://github.com/prawnwire/prawnwire-java)
(`com.prawnwire:prawnwire-java`, version 0.1.0). The project needs Java 17 or newer and Maven, and is
a multi-module build:

| Module | Contents |
|---|---|
| `examples` | The plain examples, one class each, and two small servers built on the JDK's own `HttpServer`. |
| `spring-boot-app` | A Spring Boot app with a send route and a webhook route. |
| `javalin-app` | A Javalin app with the same two routes. |
| `shared` | What the two apps share (validation, the SDK calls, the signature check) and the environment helpers. |
| `e2e` | The test program that `test.sh` runs. |

## Setup

You need a Prawnwire API key. Use a `pw_test_` key to try things out: it runs every check a live key does, answers
like a real send, and delivers nothing.

```sh
cp .env.example .env     # then fill it in
set -a; . ./.env; set +a # Java does not read .env itself: load it into your shell
mvn -q package           # builds every module and copies its dependencies to target/lib
```

`.env.example` lists every variable and what it is for. A program is started with its module's classes
and libraries on the class path:

```sh
java -cp 'examples/target/classes:examples/target/lib/*' examples.BasicSend
```

## The examples

Replace `examples.BasicSend` above with one of these:

| Class | What it shows |
|---|---|
| `examples.BasicSend` | One message with text and HTML bodies and a tag. |
| `examples.BatchSend` | `sendBatch` with three messages, one of which the API refuses. It reads every result by position and keeps the refused ones apart, because the call itself succeeds and the accepted messages must not be sent twice. |
| `examples.Attachments` | A file from raw bytes and a file whose content is already base64. |
| `examples.CidAttachments` | An inline image: an attachment with a content id, shown by `<img src="cid:logo">`. |
| `examples.Domains` | Lists your domains and their verification status. |
| `examples.PreventThreading` | Two messages with the same subject, each with a unique `X-Entity-Ref-ID` header, so Gmail keeps them as separate conversations. |
| `examples.DoubleOptIn` | A server. `POST /subscribe` emails a confirmation link; the link carries an HMAC signed token that expires. `GET /confirm` checks it and adds the contact with a consent statement. |
| `examples.Inbound` | A server for an agent mailbox. `POST /webhook` verifies `Prawnwire-Signature` on the raw body, handles `agent.message.received` by reading the message by id and replying in its thread. |
| `examples.NewsletterContacts` | Adds a contact with a consent statement, adds and removes a tag, lists contacts and lists. Needs Newsletters turned on. |

The apps:

```sh
java -cp 'spring-boot-app/target/classes:spring-boot-app/target/lib/*' app.SpringApp
java -cp 'javalin-app/target/classes:javalin-app/target/lib/*' app.JavalinApp

curl -X POST localhost:3000/send -H 'Content-Type: application/json' \
  -d '{"to":"grace@example.org","subject":"Hello","text":"Hi there"}'
```

The servers listen on `PORT` (3000 by default) and print `listening on :<port>`.

### Notes on the servers

- `/send` checks its input before it calls the API: one plain address in `to`, a one line
  subject of up to 200 characters, a text of up to 10000 bytes, no unknown fields, a body of at most
  1 MiB. A refusal from Prawnwire is logged by status and code and answered with a
  generic 502; the caller never sees the API's message or any key.
- `/webhook` reads the raw bytes and calls `Webhooks.verifySignature` before it parses them.
  A wrong, missing or stale signature is a 401. Do not take the body as a parsed `@RequestBody` or `ctx.bodyAsClass`:
  the signature covers the exact bytes.
- `DoubleOptIn` keeps no state. Its token is `<email>.<expiry>.<hmac>`; change any part and it is refused.
  Some mail scanners open every link in a message, so for a real product have `GET /confirm`
  show a button that posts, and add rate limiting or a captcha to `/subscribe`.
- `Inbound` answers within the 10 seconds Prawnwire waits. For slow work, answer 200 and queue it.

## Not included

Prawnwire has no scheduled sends, templates, segments, automations or metrics, so there are no examples for them.

## Tests

```sh
./test.sh
```

`test.sh` needs Docker. It builds the SDK from `../../prawnwire-java` in a `maven:3.9-eclipse-temurin-21` container (limited to 3 CPUs),
installs it there under the published coordinates, builds this project against it, and runs `e2e`.
That program starts a mock of the Prawnwire API, runs every example and every app route against it, and fails
unless each request was the expected one: the method, path, key, and the fields that matter. It also sends webhooks with a good
signature and with bad ones. It makes no network call to Prawnwire and uses no real key. Maven's repository is kept in the named volume
`prawnwire-examples-java-m2`; nothing is left running.
