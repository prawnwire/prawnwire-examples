# Prawnwire Ruby examples

Small, readable examples for the [Prawnwire](https://prawnwire.com) email API and its Ruby gem (`gem install prawnwire`),
plus two apps: Rails (using the Action Mailer delivery method) and Sinatra.

## Setup

You need Ruby 3.1 or newer and a Prawnwire API key with the `email:send` scope. Send from an address on one of your
verified domains.

```sh
bundle install
cp .env.example .env   # then fill in the key and the addresses
```

`.env.example` lists every setting. The examples read `.env` and the environment; the environment wins.

| Setting | Used by |
|---|---|
| `PRAWNWIRE_API_KEY` | everything |
| `PRAWNWIRE_BASE_URL` (optional) | everything: point the client at another API |
| `EMAIL_FROM`, `EMAIL_TO` | the examples that send, and the apps' sender |
| `PRAWNWIRE_WEBHOOK_SECRET` | `inbound.rb` and the apps |
| `DOUBLE_OPTIN_SECRET`, `APP_URL`, `OPTIN_TTL_SECONDS` | `double_optin.rb` |

A key that starts with `pw_test_` answers like a real send but queues nothing, so you can run every sending example
safely with one.

## Examples

Run each one from this folder, for example `bundle exec ruby examples/basic_send.rb`.

| File | What it shows |
|---|---|
| `basic_send.rb` | One email with text and HTML bodies, a tag and metadata |
| `batch_send.rb` | Up to 500 messages in one request, and handling a batch where some are accepted and some refused |
| `with_attachments.rb` | Attachments from a file on disk and from memory |
| `with_cid_attachments.rb` | An inline image referenced from the HTML with `cid:` |
| `domains.rb` | Listing your domains and their status (needs `domains:read`) |
| `prevent_threading.rb` | A unique `X-Entity-Ref-ID` header so Gmail does not group similar messages |
| `double_optin.rb` | Your app sends its own confirmation link with a signed, expiring token; on confirmation it adds the contact with a consent statement |
| `inbound.rb` | An agent mailbox: receive the `agent.message.received` webhook, verify the signature on the raw body, read the message by id, reply in the thread |
| `newsletter_contacts.rb` | Add a contact with a consent statement, look it up, tag it (needs Newsletters turned on) |
| `with_template.rb` | Send a message with a template and its values (`--create` makes the `receipt` template first) |
| `events.rb` | Record an event for a contact, with an idempotency key (needs Newsletters turned on) |

`double_optin.rb` takes a command: `bundle exec ruby examples/double_optin.rb subscribe grace@example.org`, then
`... confirm <token>` with the token from the link in the email. Tokens are signed with `DOUBLE_OPTIN_SECRET` and
expire after `OPTIN_TTL_SECONDS` (an hour by default).

`inbound.rb` starts a small WEBrick server on `PORT` (8000 by default). Create a webhook endpoint that points at its
public `/webhook` address with `client.agent_webhooks.create(url: ..., events: ['agent.message.received'])` and put the
`secret` it returns in `PRAWNWIRE_WEBHOOK_SECRET`. The secret is shown once.

## Apps

Each app has its own `Gemfile`, a `POST /send` route (JSON body `{"to", "subject", "message"}`) and
`POST /webhooks/prawnwire`. They validate the input, answer a generic error when the API refuses a message (never the
API's own answer, and never the key), and answer 400 to a webhook whose signature is wrong, missing or old.

| App | Run |
|---|---|
| `rails_app/` | `cd rails_app && bundle install && bundle exec rackup config.ru -p 3000`. `NoteMailer` goes out through `config.action_mailer.delivery_method = :prawnwire`; the `X-Prawnwire-Tag` header becomes the tag |
| `sinatra_app/` | `cd sinatra_app && bundle install && PORT=4567 bundle exec ruby app.rb` |

```sh
curl -X POST localhost:4567/send -H 'Content-Type: application/json' \
  -d '{"to": "grace@example.org", "subject": "Hello", "message": "Hi Grace"}'
```

The Sinatra app keeps the ids of answered webhook events in memory and the Rails app in `Rails.cache` (a memory store).
With more than one process, use a shared store.

## Tests

`./test.sh` starts a `ruby:3.3` container (with `--cpus=3`), installs the gems for the examples and both apps there,
swapping the published `prawnwire` gem for the local `../../prawnwire-ruby` checkout (set `PRAWNWIRE_RUBY_SDK` to use
another path), and removes the container when it ends. It starts a local mock of the Prawnwire API, runs every example
and every app route against it, and fails unless each request was the expected one, including webhooks with good and
bad signatures. It makes no network call to Prawnwire and uses no real key. Installed gems go to `vendor/`, which git
ignores.
