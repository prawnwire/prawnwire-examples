# End-to-end testing with Prawnwire, Next.js and Playwright

A small [Next.js](https://nextjs.org) app signs people in with a link sent by email, and [Playwright](https://playwright.dev)
tests prove the whole flow works in a real browser. The tests need no real inbox: each test creates a
**throwaway Prawnwire agent mailbox**, types its address into the app, waits for the sign-in email to arrive in that
mailbox, reads the link out of it through the API and opens it. The mailbox is deleted when the test ends.

## How it works

### The app

- The home page shows a sign-in form, "Check your inbox" after you ask for a link, or "Signed in" when you have a session.
- The server action `requestLink` ([typescript/app/actions.ts](typescript/app/actions.ts)) emails a link with the
  Prawnwire Node SDK. The link holds the address, a random id and an expiry, signed with HMAC SHA-256. Nothing about
  it is stored except the ids of links already used.
- The link opens `/verify`, which shows a button. Pressing it calls `signIn`, which checks the signature and the
  expiry, refuses a link that was used before, and sets a signed, `httpOnly` session cookie. (A page that signed you
  in on load would let a mail scanner that opens links use up your link.)
- The API key is only read on the server. `lib/config.ts` imports `server-only`.

### The tests

- The tests are in [typescript/tests/sign-in.spec.ts](typescript/tests/sign-in.spec.ts).
- The `inbox` fixture ([typescript/tests/support/inbox.ts](typescript/tests/support/inbox.ts)) creates a throwaway
  mailbox (`agentMailboxes.create` with `kind: "throwaway"`), waits until it is `ready`, and deletes it afterwards.
  `waitForLink` polls `agentMailboxes.messages.list` with a `since` time (a bounded `expect.poll`, no fixed sleeps),
  reads the newest message with `messages.get` and returns its sign-in link. The message already has its `links`
  pulled out of the text and HTML.
- The cases: the link signs you in; a link works once; a link that was changed is refused; asking again sends a second
  link that works; a bad address is stopped before any email is sent.
- Playwright starts the app for you (`webServer` in [typescript/playwright.config.ts](typescript/playwright.config.ts)).

## What you need

- Node.js 22 or newer
- A Prawnwire API key with the `agent_mailboxes` scope and the `email:send` scope, a verified domain the app can send
  from, and a domain that can host agent mailboxes (they can be the same).
- Chromium or Chrome. Either let Playwright download one (`npx playwright install chromium`), or point
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` at one you have. The path is never written into the project.

## Run it against Prawnwire

```bash
cd typescript
npm install
cp ../.env.example .env.local   # then edit it; the app reads it
set -a; . ./.env.local; set +a  # the tests read the same variables from the environment
npm run test:e2e                # builds the app, starts it, runs the tests
```

A test key (`pw_test_...`) sends nothing, so the mailbox would never receive the email: use a live key for a real
run. The throwaway mailboxes count toward your plan's limit while they exist.

## Run the local checks

```bash
./test.sh
```

It packs the local SDK from a temporary copy, installs the project in a temporary folder, type checks and builds the
app, starts a small local mock of the Prawnwire API (no network call to Prawnwire, no real key) and runs the whole
Playwright suite against it. The mock puts mail sent to a mailbox it holds into that mailbox, like the real service.
Afterwards it checks that the API saw the expected calls: one mailbox created and deleted per test that uses one, the sign-in emails
sent to those addresses, and the mail read back with a `since` time. It uses a free port, leaves no process, and
removes `node_modules`, `.next` and the test results. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the browser to use.

## What Prawnwire does not have

There are no scheduled sends, templates, segments, automations or metrics, so none are shown.
