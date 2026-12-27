# Prawnwire PHP examples

Small, readable examples for the [Prawnwire](https://prawnwire.com) email API and its PHP client
(`composer require prawnwire/prawnwire-php`), plus three apps: plain PHP, Slim and Symfony.

## Setup

You need PHP 8.1 or newer with `ext-curl`, Composer, and a Prawnwire API key with the `email:send` scope. Send from an
address on one of your verified domains.

```sh
composer install
cp .env.example .env   # then fill in the key and the addresses
```

The Symfony app has its own `composer.json` (it needs PHP 8.2): run `composer install` in `symfony_app/` too. It reads
the same `.env`.

`.env.example` lists every setting. The examples read `.env` and the environment; the environment wins.

| Setting | Used by |
|---|---|
| `PRAWNWIRE_API_KEY` | everything |
| `PRAWNWIRE_BASE_URL` (optional) | everything: point the client at another API |
| `EMAIL_FROM`, `EMAIL_TO` | the examples that send, and the apps' sender |
| `PRAWNWIRE_WEBHOOK_SECRET` | `inbound.php` and the apps |
| `DOUBLE_OPTIN_SECRET`, `APP_URL`, `OPTIN_TTL_SECONDS` | `double_optin.php` |

A key that starts with `pw_test_` answers like a real send but queues nothing, so you can run every sending example
safely with one.

## Examples

Run each one from this folder, for example `php examples/basic_send.php`.

| File | What it shows |
|---|---|
| `basic_send.php` | One email with text and HTML bodies, a tag and metadata |
| `batch_send.php` | Up to 500 messages in one request, and handling a batch where some are accepted and some refused |
| `with_attachments.php` | Attachments from a file on disk and from memory |
| `with_cid_attachments.php` | An inline image referenced from the HTML with `cid:` |
| `domains.php` | Listing your domains and their status (needs `domains:read`) |
| `prevent_threading.php` | A unique `X-Entity-Ref-ID` header so Gmail does not group similar messages |
| `double_optin.php` | Your app sends its own confirmation link with a signed, expiring token; on confirmation it adds the contact with a consent statement |
| `inbound.php` | An agent mailbox: receive the `agent.message.received` webhook, verify the signature on the raw body, read the message by id, reply in the thread |
| `newsletter_contacts.php` | Add a contact with a consent statement, look it up, tag it (needs Newsletters turned on) |
| `with_template.php` | Send a message with a template and its values (`--create` makes the `receipt` template first) |
| `events.php` | Record an event for a contact, with an idempotency key (needs Newsletters turned on) |

`double_optin.php` takes a command: `php examples/double_optin.php subscribe grace@example.org`, then
`php examples/double_optin.php confirm <token>` with the token from the link in the email. Tokens are signed with
`DOUBLE_OPTIN_SECRET` and expire after `OPTIN_TTL_SECONDS` (an hour by default).

`inbound.php` is the endpoint itself: `php -S 127.0.0.1:8000 examples/inbound.php`. Create a webhook endpoint that points
at its public `/webhook` address with `$prawnwire->agentWebhooks->create(['url' => ..., 'events' => [...]])` and put the
`secret` it returns in `PRAWNWIRE_WEBHOOK_SECRET`. The secret is shown once.

## Apps

Each app has `POST /send` (JSON body `{"to", "subject", "message"}`) and `POST /webhooks/prawnwire`. They validate the
input, answer a generic error when the API refuses a message (never the API's own answer, and never the key), and
answer 400 to a webhook whose signature is wrong, missing or old.

| App | Run |
|---|---|
| `plain_app/` | `php -S 127.0.0.1:8000 -t plain_app` |
| `slim_app/` | `php -S 127.0.0.1:8000 -t slim_app/public` |
| `symfony_app/` | `cd symfony_app && php -S 127.0.0.1:8000 -t public` |

```sh
curl -X POST localhost:8000/send -H 'Content-Type: application/json' \
  -d '{"to": "grace@example.org", "subject": "Hello", "message": "Hi Grace"}'
```

PHP starts every request fresh, so the apps do not remember which webhook events they answered. Prawnwire may deliver
an event more than once: keep the event ids you have answered in your database and skip repeats.

## Tests

`./test.sh` starts a `composer:2` container (with `--cpus=3`), installs the packages for the root project and the
Symfony app there, swapping the published `prawnwire/prawnwire-php` for the local `../../prawnwire-php` checkout (set
`PRAWNWIRE_PHP_SDK` to use another path), and removes the container when it ends. It starts a local mock of the Prawnwire
API, runs every example and every app route against it, and fails unless each request was the expected one, including
webhooks with good and bad signatures. It makes no network call to Prawnwire and uses no real key. Installed packages go
to `vendor/`, which git ignores.
