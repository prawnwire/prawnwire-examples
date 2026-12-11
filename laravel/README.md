# Prawnwire Laravel example

A small Laravel 12 app that sends mail through Prawnwire with the
[prawnwire-laravel](https://prawnwire.com) package (`composer require prawnwire/prawnwire-laravel`): the `prawnwire`
mail transport, a Mailable, and the signed webhook route.

## Setup

You need PHP 8.2 or newer, Composer, and a Prawnwire API key with the `email:send` scope. Send from an address on one of
your verified domains.

```sh
composer install
cp .env.example .env
php artisan key:generate   # fills APP_KEY in .env
```

Then fill in `.env`:

| Setting | Used for |
|---|---|
| `PRAWNWIRE_API_KEY` | the mail transport and the `Prawnwire` facade |
| `PRAWNWIRE_BASE_URL` (optional) | point the client at another API |
| `MAIL_MAILER=prawnwire`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | send every mail through Prawnwire from this address |
| `PRAWNWIRE_WEBHOOK_SECRET` | the `whsec_` secret the webhook route checks |

A key that starts with `pw_test_` answers like a real send but queues nothing.

## What is in it

| File | What it shows |
|---|---|
| `config/mail.php` | The `prawnwire` mailer: `'transport' => 'prawnwire'` |
| `app/Mail/NoteMail.php` | A Mailable with HTML and text views, and a tag and metadata set with Symfony headers |
| `app/Http/Controllers/EmailController.php` | `POST /send`: validates the input, sends the Mailable, answers a generic error when the API refuses it (never the API's own answer, and never the key) |
| `app/Listeners/ReplyToInboundMessage.php` | An agent mailbox: on `agent.message.received`, read the message by id and reply in its thread |
| `routes/api.php` | The send route. The webhook route `POST /prawnwire/webhook` comes from the package |

The package route checks the `Prawnwire-Signature` header against the raw body before anything runs, answers 403 to a
wrong, missing or old signature, fires the package's events, and answers 204. The listener is found by the type of its
`handle()` argument and remembers answered event ids in the cache (`CACHE_STORE=file`), because Prawnwire may deliver an
event more than once.

Create the webhook endpoint with the facade (the secret is shown once):

```php
Prawnwire::agentWebhooks()->create(['url' => 'https://example.com/prawnwire/webhook', 'events' => ['agent.message.received']]);
```

## Run

```sh
php artisan serve
curl -X POST localhost:8000/send -H 'Content-Type: application/json' \
  -d '{"to": "grace@example.org", "subject": "Hello", "message": "Hi Grace"}'
```

## Tests

`./test.sh` starts a `composer:2` container (with `--cpus=3`), installs the app there with the local
`prawnwire-laravel` and `prawnwire-php` checkouts from the folder two levels up swapped in for the published packages
(set `PRAWNWIRE_SDKS` to the folder that holds them elsewhere), and removes the container when it ends. It starts a local
mock of the Prawnwire API, runs the send route and the webhook route against it, and fails unless each request was the
expected one, including webhooks with good and bad signatures. It makes no network call to Prawnwire and uses no real
key. Installed packages go to `vendor/`, which git ignores.
