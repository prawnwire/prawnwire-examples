# Prawnwire examples for Astro

Send mail, handle a webhook and manage newsletter contacts with the [Prawnwire](https://prawnwire.com) Node SDK from a Astro app. The app has one plain page that links to every example, and each example is a server route.

There are two copies of the same app:

* `typescript/`: written in TypeScript.
* `javascript/`: written in plain JavaScript.

The routes are Astro endpoints under `src/pages/api`, and the double opt-in confirmation is a page (`.astro`) that handles both the GET that shows the button and the POST that confirms. Shared server code lives in `src/lib`.

## Requirements

* Node.js 22.23.4 or newer.
* A Prawnwire API key, and a verified sending domain. A `pw_test_` key accepts messages but queues nothing, which is enough to try the routes.

## Set up

```bash
cd typescript            # or javascript
cp ../.env.example .env  # fill in the values, see below
npm install
npm run dev      # http://localhost:4321, set APP_URL to match
```

Settings are declared in `astro.config.mjs` with Astro's type-safe environment variables (`env.schema`, all `context: 'server'` and `access: 'secret'`) and imported from `astro:env/server`, which client code cannot import. In development Astro reads `.env`. A built app does not read it by itself: run `npm run build`, then `node --env-file=.env dist/server/entry.mjs`.

| Variable | Used for |
| --- | --- |
| `PRAWNWIRE_API_KEY` | Authenticates every call. It stays on the server. |
| `PRAWNWIRE_BASE_URL` | Optional. Defaults to `https://api.prawnwire.com/v1`. |
| `EMAIL_FROM` | The sender of every message. It must be on a verified domain. |
| `EMAIL_TO` | The address the curl commands below send to. |
| `PRAWNWIRE_WEBHOOK_SECRET` | Verifies webhook signatures (`whsec_...`). |
| `DOUBLE_OPTIN_SECRET` | Signs the double opt-in links. |
| `APP_URL` | The public address of the app, used to build the confirmation link. |
| `OPTIN_TTL_SECONDS` | Optional. How long a confirmation link works. Defaults to 3600. |

## The examples

| Example | Route | Code (in `typescript/`, the same path with `.js` in `javascript/`; `.astro` files keep their name) |
| --- | --- | --- |
| Basic send | `POST /api/send` | `src/pages/api/send.ts` |
| Batch send | `POST /api/send-batch` | `src/pages/api/send-batch.ts` |
| Template send | `POST /api/send-template` | `src/pages/api/send-template.ts` |
| Record event | `POST /api/events` | `src/pages/api/events.ts` |
| Attachments | `POST /api/send-attachment` | `src/pages/api/send-attachment.ts` |
| Inline (cid) attachments | `POST /api/send-cid` | `src/pages/api/send-cid.ts` |
| Domains | `GET /api/domains` | `src/pages/api/domains.ts` |
| Prevent threading | `POST /api/send-unthreaded` | `src/pages/api/send-unthreaded.ts` |
| Double opt-in, step 1: send the link | `POST /api/double-optin/subscribe` | `src/pages/api/double-optin/subscribe.ts` |
| Double opt-in, step 2: confirm | `GET and POST /double-optin/confirm` | `src/pages/double-optin/confirm.astro` |
| Inbound (agent mailbox webhook) | `POST /api/webhook` | `src/pages/api/webhook.ts` |
| Newsletter contacts | `POST and GET /api/contacts` | `src/pages/api/contacts.ts` |

The home page (`/`) lists them with a curl command for each. To try one:

```bash
set -a; source .env; set +a
curl -X POST http://localhost:4321/api/send \
  -H 'content-type: application/json' \
  -d "{\"to\":\"$EMAIL_TO\",\"subject\":\"Hello\",\"message\":\"Sent from my app\"}"
```

Things worth reading in the code:

* **Batch send** answers HTTP 200 even when some messages are refused. `emails.sendBatch` returns one result per message, in order, with `ok: false` and an `errorCode` for each refusal. The route reports the two groups separately.
* **Prevent threading** adds a header with a new UUID to every message (`X-Entity-Ref-ID`), so Gmail does not group messages that share a subject.
* **Double opt-in** keeps no state of its own. The link carries an HMAC signed token with the address and an expiry. Opening the link only shows a button, so a mail scanner that prefetches links does not subscribe anyone. Pressing the button adds the contact with a consent statement.
* **Inbound** reads the body as raw text, verifies `Prawnwire-Signature` with `webhooks.verifySignature` before parsing, ignores events it has already answered, reads the message by id with `agentMailboxes.messages.get`, and replies in thread with `replyToMessageId`. It never answers mail the mailbox sent itself, and answers 500 when it cannot read the message so that Prawnwire delivers the event again.
* Every route validates its input, logs only the status and code of an API failure, and answers a fixed error. The API key and secrets are read on the server and never appear in a response.

### Set up the inbound webhook

Create an agent mailbox on a verified domain and a webhook endpoint that points at this app, once:

```js
import { Prawnwire } from 'prawnwire';

const prawnwire = new Prawnwire(process.env.PRAWNWIRE_API_KEY);
await prawnwire.agentMailboxes.create({ localPart: 'support', domain: 'example.com', name: 'Support', kind: 'kept' });
const endpoint = await prawnwire.agentWebhooks.create({
  url: 'https://your-public-address.example.com/api/webhook',
  events: ['agent.message.received'],
});
console.log(endpoint.secret); // shown once: put it in PRAWNWIRE_WEBHOOK_SECRET
```

To try it on your own machine, expose the app with a tunnel (any tool that gives you a public https address), and use that address as the endpoint URL and as `APP_URL`.

## Test

```bash
./test.sh                       # both apps
VARIANTS=typescript ./test.sh   # one app
```

`test.sh` packs the local Node SDK, installs each app in a temporary copy, type checks and builds it, starts it on a free port, and calls every route against a small local mock of the Prawnwire API (`test/mock-prawnwire.mjs`). It fails unless each route answers as expected and sends exactly the requests the API should receive, including a webhook with a good and with a bad signature. It makes no network calls and needs no key. The temporary copy is deleted when it ends.

## Left out

Scheduled sends, templates, segments, automations and metrics are not here because Prawnwire does not have them.

Built with Astro 7 and `@astrojs/node` in standalone mode, with `output: 'server'`. Astro's origin check for form posts (`security.checkOrigin`) stays on.
