# Prawnwire Python examples

Small, readable examples for the [Prawnwire](https://prawnwire.com) email API and its Python client
(`pip install prawnwire`), plus three web apps: Flask, FastAPI and Django.

## Setup

You need Python 3.9 or newer and a Prawnwire API key with the `email:send` scope. Send from an address on one of your
verified domains.

```sh
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then fill in the key and the addresses
```

`.env.example` lists every setting. The examples read `.env` and the environment; the environment wins.

| Setting | Used by |
|---|---|
| `PRAWNWIRE_API_KEY` | everything |
| `PRAWNWIRE_BASE_URL` (optional) | everything: point the client at another API |
| `EMAIL_FROM`, `EMAIL_TO` | the examples that send |
| `PRAWNWIRE_WEBHOOK_SECRET` | `inbound.py` and the apps |
| `DOUBLE_OPTIN_SECRET`, `APP_URL`, `OPTIN_TTL_SECONDS` | `double_optin.py` |

A key that starts with `pw_test_` answers like a real send but queues nothing, so you can run every sending example
safely with one.

## Examples

Run each one from this folder, for example `python examples/basic_send.py`.

| File | What it shows |
|---|---|
| `basic_send.py` | One email with text and HTML bodies, a tag and metadata |
| `batch_send.py` | Up to 500 messages in one request, and handling a batch where some are accepted and some refused |
| `with_attachments.py` | Attachments from a file on disk and from memory |
| `with_cid_attachments.py` | An inline image referenced from the HTML with `cid:` |
| `domains.py` | Listing your domains and their status (needs `domains:read`) |
| `prevent_threading.py` | A unique `X-Entity-Ref-ID` header so Gmail does not group similar messages |
| `double_optin.py` | Your app sends its own confirmation link with a signed, expiring token; on confirmation it adds the contact with a consent statement |
| `inbound.py` | An agent mailbox: receive the `agent.message.received` webhook, verify the signature on the raw body, read the message by id, reply in the thread |
| `newsletter_contacts.py` | Add a contact with a consent statement, look it up, tag it (needs Newsletters turned on) |
| `with_template.py` | Send a message with a template and its values (`--create` makes the `receipt` template first) |
| `events.py` | Record an event for a contact, with an idempotency key (needs Newsletters turned on) |

`double_optin.py` takes a command: `python examples/double_optin.py subscribe grace@example.org`, then
`python examples/double_optin.py confirm <token>` with the token from the link in the email. Tokens are signed with
`DOUBLE_OPTIN_SECRET` and expire after `OPTIN_TTL_SECONDS` (an hour by default).

`inbound.py` starts a small server on `PORT` (8000 by default). Create a webhook endpoint that points at its public
`/webhook` address with `prawnwire.agent_webhooks.create(url=..., events=["agent.message.received"])` and put the
`secret` it returns in `PRAWNWIRE_WEBHOOK_SECRET`. The secret is shown once.

## Apps

Each app has `POST /send` (JSON body `{"to", "subject", "message"}`) and `POST /webhooks/prawnwire`. They validate
the input, answer a generic error when the API refuses a message (never the API's own answer, and never the key),
and answer 400 to a webhook whose signature is wrong, missing or old.

| App | Run |
|---|---|
| `flask_app/` | `cd flask_app && flask --app app run --port 5000` |
| `fastapi_app/` | `cd fastapi_app && uvicorn main:app --port 8000` (uses `AsyncPrawnwire`; invalid input answers 422) |
| `django_app/` | `cd django_app && python manage.py runserver 8000` |

```sh
curl -X POST localhost:5000/send -H 'Content-Type: application/json' \
  -d '{"to": "grace@example.org", "subject": "Hello", "message": "Hi Grace"}'
```

The apps keep the ids of answered webhook events in memory. With more than one process, keep them in a shared store.

## Tests

`./test.sh` installs the packages with [uv](https://docs.astral.sh/uv/) into `.venv`, swapping the published
`prawnwire` for the local `../../prawnwire-python` checkout (set `PRAWNWIRE_PYTHON_SDK` to use another path). It starts a
local mock of the Prawnwire API, runs every example and every app route against it, and fails unless each request was
the expected one, including webhooks with good and bad signatures. It makes no network call to Prawnwire and uses no
real key.
