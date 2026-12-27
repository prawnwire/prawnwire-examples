// Starts a local mock of the Prawnwire API, starts the built app against it, and runs every route.
// It fails (exit code 1) unless each route answered as expected AND sent exactly the expected requests to the API.
// It makes no network calls to Prawnwire and uses no real key.
//
// Environment:
//   APP_DIR      directory to start the app in (default: the current directory)
//   APP_START    shell command that starts the built app and keeps running (default: npm run start --silent)
//   ROUTE_MAP    JSON that replaces default route paths, by name (send, sendBatch, ... see `routes` below)
//   INDEX_CHECK  `links` (default) requires the home page HTML to mention every route; `status` only needs a 200
//   FRAMEWORK_REJECTS_BAD_JSON  set to 1 when the framework itself answers 400 to a body that is not JSON, before any route runs
//   READY        regular expression for the line the app prints when it listens (default: the port number)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import net from "node:net";
import { MOCK_API_KEY, signWebhook, startMock } from "./mock-prawnwire.mjs";

const appDir = process.env.APP_DIR ?? process.cwd();
const startCommand = process.env.APP_START ?? "npm run start --silent";
const routes = {
  send: "/api/send",
  sendBatch: "/api/send-batch",
  sendTemplate: "/api/send-template",
  events: "/api/events",
  sendAttachment: "/api/send-attachment",
  sendCid: "/api/send-cid",
  sendUnthreaded: "/api/send-unthreaded",
  domains: "/api/domains",
  subscribe: "/api/double-optin/subscribe",
  confirm: "/double-optin/confirm",
  contacts: "/api/contacts",
  webhook: "/api/webhook",
  ...JSON.parse(process.env.ROUTE_MAP ?? "{}"),
};

const FROM = "Example App <hello@example.com>";
const WEBHOOK_SECRET = "whsec_example_secret_0123456789abcdef";
const OPTIN_SECRET = "example-double-opt-in-secret-0123456789";
const MAILBOX = "agent@example.com";

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const mock = await startMock();
const port = await freePort();
const apiPort = await freePort();
const base = `http://localhost:${port}`;
const appEnv = {
  ...process.env,
  NODE_ENV: "production",
  HOST: "127.0.0.1",
  PORT: String(port),
  API_PORT: String(apiPort),
  ORIGIN: base,
  APP_URL: base,
  PRAWNWIRE_API_KEY: MOCK_API_KEY,
  PRAWNWIRE_BASE_URL: mock.baseUrl,
  PRAWNWIRE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  DOUBLE_OPTIN_SECRET: OPTIN_SECRET,
  EMAIL_FROM: FROM,
  EMAIL_TO: "team@example.com",
};

// --- the app process -------------------------------------------------------------------------------
const child = spawn("bash", ["-c", startCommand], { cwd: appDir, env: appEnv, detached: true, stdio: ["ignore", "pipe", "pipe"] });
let output = "";
const ready = new Promise((resolve, reject) => {
  const pattern = new RegExp(process.env.READY ?? `:${port}\\b`);
  const onData = (chunk) => {
    output += chunk;
    if (pattern.test(output)) resolve();
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.once("error", reject);
  child.once("exit", (code, signal) => reject(new Error(`the app exited before it listened (code ${code}, signal ${signal})`)));
});

async function stopApp() {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const closed = new Promise((resolve) => child.once("close", resolve));
  const kill = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // the group is already gone
    }
  };
  kill("SIGTERM");
  const force = setTimeout(() => kill("SIGKILL"), 10_000);
  await closed;
  clearTimeout(force);
  kill("SIGKILL");
}

// --- helpers ---------------------------------------------------------------------------------------
const seen = []; // every response body, to prove no key or secret ever reaches a client

async function call(method, path, { json, form, raw, headers = {} } = {}) {
  const init = { method, redirect: "manual", headers: { origin: base, ...headers } };
  if (json !== undefined) {
    init.body = JSON.stringify(json);
    init.headers["content-type"] = "application/json";
  } else if (form !== undefined) {
    init.body = new URLSearchParams(form).toString();
    init.headers["content-type"] = "application/x-www-form-urlencoded";
  } else if (raw !== undefined) {
    init.body = raw;
    init.headers["content-type"] ??= "application/json";
  }
  const response = await fetch(base + path, init);
  const text = await response.text();
  seen.push(text);
  return { status: response.status, headers: response.headers, text, json: () => JSON.parse(text) };
}

const results = [];
async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.log(`FAIL ${name}\n       ${String(error.message).split("\n").join("\n       ")}`);
  }
}

/** The requests the API got since `mark`, which must be exactly the listed method and path pairs, in order. */
function expectUpstream(mark, expected) {
  const got = mock.since(mark);
  assert.deepEqual(
    got.map((r) => `${r.method} ${r.path}`),
    expected,
    "the app made different requests to the Prawnwire API than expected",
  );
  return got;
}
const noUpstream = (mark) => expectUpstream(mark, []);
const mailbox = encodeURIComponent(MAILBOX);

function expectInvalid(response, field) {
  assert.equal(response.status, 400, response.text);
  const body = response.json();
  assert.equal(body.error, "invalid_request");
  if (field) assert.ok(body.fields.includes(field), `fields should name ${field}: ${response.text}`);
}

const b64url = (text) => Buffer.from(text).toString("base64url");
function makeToken(email, name, secret, exp) {
  const body = b64url(JSON.stringify({ email, name, exp }));
  return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`;
}

// --- the routes ------------------------------------------------------------------------------------
async function run() {
  await ready;

  await step("home page links to every example", async () => {
    const page = await call("GET", "/");
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type") ?? "", /html/);
    if ((process.env.INDEX_CHECK ?? "links") === "links") {
      for (const [name, path] of Object.entries(routes)) assert.ok(page.text.includes(path), `the home page does not mention ${name} (${path})`);
    }
  });

  await step("basic send: sends one message from the configured sender", async () => {
    const mark = mock.requests.length;
    const response = await call("POST", routes.send, { json: { to: "grace@example.com", subject: "Hello", message: "Hi <b>Grace</b> & co" } });
    assert.equal(response.status, 202, response.text);
    assert.equal(typeof response.json().id, "string");
    const [request] = expectUpstream(mark, ["POST /email"]);
    assert.equal(request.json.From, FROM);
    assert.equal(request.json.To, "grace@example.com");
    assert.equal(request.json.Subject, "Hello");
    assert.equal(request.json.TextBody, "Hi <b>Grace</b> & co");
    assert.ok(request.json.HtmlBody.includes("Grace") && !request.json.HtmlBody.includes("<b>"), "the HTML body must escape the message");
  });

  await step("basic send: refuses bad input before calling the API", async () => {
    const mark = mock.requests.length;
    const good = { to: "grace@example.com", subject: "Hello", message: "Hi" };
    expectInvalid(await call("POST", routes.send, { json: { ...good, to: "not-an-email" } }), "to");
    expectInvalid(await call("POST", routes.send, { json: { ...good, subject: "Hi\r\nBcc: x@example.com" } }), "subject");
    expectInvalid(await call("POST", routes.send, { json: { ...good, message: "" } }), "message");
    expectInvalid(await call("POST", routes.send, { json: {} }));
    const notJson = await call("POST", routes.send, { raw: "{ not json" });
    if (process.env.FRAMEWORK_REJECTS_BAD_JSON === "1") assert.equal(notJson.status, 400, notJson.text);
    else expectInvalid(notJson);
    noUpstream(mark);
  });

  await step("basic send: a refusal from the API is not echoed", async () => {
    const mark = mock.requests.length;
    const response = await call("POST", routes.send, { json: { to: "refused@example.com", subject: "Hello", message: "Hi" } });
    assert.equal(response.status, 502, response.text);
    assert.deepEqual(response.json(), { error: "send_failed" });
    expectUpstream(mark, ["POST /email"]);
  });

  await step("batch send: reports sent and refused messages separately", async () => {
    const mark = mock.requests.length;
    const response = await call("POST", routes.sendBatch, { json: { recipients: ["a@example.com", "refused@example.com", "b@example.com"] } });
    assert.equal(response.status, 200, response.text);
    const { results: items } = response.json();
    assert.equal(items.length, 3);
    assert.deepEqual([items[0].to, items[0].status, typeof items[0].id], ["a@example.com", "sent", "string"]);
    assert.deepEqual(items[1], { to: "refused@example.com", status: "refused", code: 406 });
    assert.deepEqual([items[2].to, items[2].status], ["b@example.com", "sent"]);
    const [request] = expectUpstream(mark, ["POST /email/batch"]);
    assert.deepEqual(
      request.json.map((m) => m.To),
      ["a@example.com", "refused@example.com", "b@example.com"],
    );
    assert.ok(request.json.every((m) => m.From === FROM));
  });

  await step("template send: sends one message with a template and its values", async () => {
    const mark = mock.requests.length;
    const response = await call("POST", routes.sendTemplate, { json: { to: "a@example.com", name: "Grace", receiptId: "R-1042" } });
    assert.equal(response.status, 202, response.text);
    assert.equal(typeof response.json().id, "string");
    const [request] = expectUpstream(mark, ["POST /email/withTemplate"]);
    assert.deepEqual([request.json.TemplateAlias, request.json.TemplateModel], ["receipt", { name: "Grace", receipt_id: "R-1042" }]);
    assert.equal(request.json.From, FROM);
    const refused = mock.requests.length;
    const bad = await call("POST", routes.sendTemplate, { json: { to: "nope", name: "Grace", receiptId: "R-1" } });
    assert.equal(bad.status, 400, bad.text);
    noUpstream(refused);
  });

  await step("record event: records one event for a contact", async () => {
    const mark = mock.requests.length;
    const response = await call("POST", routes.events, { json: { email: "fan@example.org", plan: "pro" } });
    assert.equal(response.status, 201, response.text);
    assert.equal(typeof response.json().id, "string");
    const [request] = expectUpstream(mark, ["POST /events"]);
    assert.deepEqual([request.json.name, request.json.email, request.json.properties], ["plan_upgraded", "fan@example.org", { plan: "pro" }]);
    const refused = mock.requests.length;
    assert.equal((await call("POST", routes.events, { json: { email: "nope", plan: "pro" } })).status, 400);
    noUpstream(refused);
  });

  await step("batch send: refuses bad input before calling the API", async () => {
    const mark = mock.requests.length;
    expectInvalid(await call("POST", routes.sendBatch, { json: { recipients: [] } }), "recipients");
    expectInvalid(await call("POST", routes.sendBatch, { json: { recipients: "a@example.com" } }), "recipients");
    expectInvalid(await call("POST", routes.sendBatch, { json: { recipients: ["a@example.com", "nope"] } }), "recipients");
    expectInvalid(await call("POST", routes.sendBatch, { json: { recipients: Array.from({ length: 51 }, (_, i) => `u${i}@example.com`) } }), "recipients");
    noUpstream(mark);
  });

  await step("attachments: sends a file as base64", async () => {
    const mark = mock.requests.length;
    const response = await call("POST", routes.sendAttachment, { json: { to: "grace@example.com" } });
    assert.equal(response.status, 202, response.text);
    const [request] = expectUpstream(mark, ["POST /email"]);
    const [file, ...rest] = request.json.Attachments;
    assert.equal(rest.length, 0);
    assert.equal(file.Name, "report.csv");
    assert.equal(file.ContentType, "text/csv");
    assert.match(Buffer.from(file.Content, "base64").toString("utf8"), /^name,plan\n/);
    assert.equal(file.ContentID ?? undefined, undefined, "a plain attachment has no content id");
    const bad = mock.requests.length;
    expectInvalid(await call("POST", routes.sendAttachment, { json: { to: "nope" } }), "to");
    noUpstream(bad);
  });

  await step("cid attachments: the HTML points at the inline image", async () => {
    const mark = mock.requests.length;
    const response = await call("POST", routes.sendCid, { json: { to: "grace@example.com" } });
    assert.equal(response.status, 202, response.text);
    const [request] = expectUpstream(mark, ["POST /email"]);
    assert.ok(request.json.HtmlBody.includes("cid:logo"));
    const [image] = request.json.Attachments;
    assert.equal(image.ContentID, "logo");
    assert.equal(image.ContentType, "image/png");
    assert.equal(Buffer.from(image.Content, "base64").subarray(1, 4).toString(), "PNG");
    const bad = mock.requests.length;
    expectInvalid(await call("POST", routes.sendCid, { json: {} }), "to");
    noUpstream(bad);
  });

  await step("domains: lists the domains", async () => {
    const mark = mock.requests.length;
    const response = await call("GET", routes.domains);
    assert.equal(response.status, 200, response.text);
    assert.deepEqual(response.json(), {
      domains: [
        { domain: "example.com", status: "verified" },
        { domain: "mail.example.org", status: "pending" },
      ],
    });
    expectUpstream(mark, ["GET /domains"]);
  });

  await step("prevent threading: every message carries a new unique header", async () => {
    const mark = mock.requests.length;
    const input = { to: "grace@example.com", subject: "Your daily update", message: "Nothing new today." };
    assert.equal((await call("POST", routes.sendUnthreaded, { json: input })).status, 202);
    assert.equal((await call("POST", routes.sendUnthreaded, { json: input })).status, 202);
    const [first, second] = expectUpstream(mark, ["POST /email", "POST /email"]);
    const idOf = (r) => r.json.Headers.find((h) => h.Name.toLowerCase() === "x-entity-ref-id")?.Value;
    assert.ok(idOf(first) && idOf(second), "each message needs an X-Entity-Ref-ID header");
    assert.notEqual(idOf(first), idOf(second));
    assert.equal(first.json.Subject, second.json.Subject);
    const bad = mock.requests.length;
    expectInvalid(await call("POST", routes.sendUnthreaded, { json: { ...input, to: "nope" } }), "to");
    noUpstream(bad);
  });

  await step("double opt-in: confirmation link, button page, then the contact is added with consent", async () => {
    // 1. Subscribe: the app emails its own signed link and adds nobody yet.
    let mark = mock.requests.length;
    const bad = await call("POST", routes.subscribe, { json: { email: "nope" } });
    expectInvalid(bad, "email");
    noUpstream(mark);
    const subscribed = await call("POST", routes.subscribe, { json: { email: "ada@example.com", name: "Ada" } });
    assert.equal(subscribed.status, 202, subscribed.text);
    assert.deepEqual(subscribed.json(), { status: "confirmation_sent" });
    const [mail] = expectUpstream(mark, ["POST /email"]);
    assert.equal(mail.json.To, "ada@example.com");
    const link = mail.json.TextBody.match(/https?:\/\/\S+/)?.[0];
    assert.ok(link, "the text body needs the confirmation link");
    assert.ok(mail.json.HtmlBody.includes(link.replaceAll("&", "&amp;")) || mail.json.HtmlBody.includes(link), "the HTML body needs the same link");
    const url = new URL(link);
    assert.equal(url.origin, base);
    assert.equal(url.pathname, routes.confirm);
    const token = url.searchParams.get("token");
    assert.ok(token);

    // 2. Opening the link only shows a button: a mail scanner that prefetches it must not subscribe anyone.
    mark = mock.requests.length;
    const page = await call("GET", `${url.pathname}${url.search}`);
    assert.equal(page.status, 200, page.text);
    assert.ok(/<form/i.test(page.text), "the confirmation page needs a form");
    noUpstream(mark);

    // 3. A tampered, expired or foreign token is refused and adds nobody.
    const flipped = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
    const expired = makeToken("ada@example.com", "Ada", OPTIN_SECRET, Math.floor(Date.now() / 1000) - 60);
    const foreign = makeToken("ada@example.com", "Ada", "another-secret", Math.floor(Date.now() / 1000) + 3600);
    for (const token of [flipped, expired, foreign, "garbage", ""]) {
      const shown = await call("GET", `${routes.confirm}?token=${encodeURIComponent(token)}`);
      assert.equal(shown.status, 400, shown.text);
      assert.ok(!/<form/i.test(shown.text));
      const posted = await call("POST", routes.confirm, { form: { token } });
      assert.equal(posted.status, 400, posted.text);
    }
    assert.equal((await call("POST", routes.confirm, { form: {} })).status, 400);
    noUpstream(mark);

    // 4. Confirming adds the contact with a consent statement.
    const confirmed = await call("POST", routes.confirm, { form: { token } });
    assert.equal(confirmed.status, 200, confirmed.text);
    assert.match(confirmed.text, /subscribed/i);
    const [upsert] = expectUpstream(mark, ["POST /contacts"]);
    assert.equal(upsert.json.email, "ada@example.com");
    assert.equal(upsert.json.name, "Ada");
    assert.equal(typeof upsert.json.consent_statement, "string");
    assert.ok(upsert.json.consent_statement.length > 10, "the consent statement should say how the person agreed");
  });

  await step("newsletter contacts: add with consent, look up, refuse bad input", async () => {
    let mark = mock.requests.length;
    const created = await call("POST", routes.contacts, { json: { email: "grace@example.com", name: "Grace", consent: true } });
    assert.equal(created.status, 201, created.text);
    assert.equal(created.json().status, "subscribed");
    const [upsert] = expectUpstream(mark, ["POST /contacts"]);
    assert.equal(upsert.json.email, "grace@example.com");
    assert.equal(typeof upsert.json.consent_statement, "string");
    assert.ok(upsert.json.consent_statement.length > 0);

    mark = mock.requests.length;
    const again = await call("POST", routes.contacts, { json: { email: "grace@example.com", consent: true } });
    assert.equal(again.status, 200, again.text);
    expectUpstream(mark, ["POST /contacts"]);

    mark = mock.requests.length;
    const found = await call("GET", `${routes.contacts}?email=${encodeURIComponent("grace@example.com")}`);
    assert.equal(found.status, 200, found.text);
    assert.equal(found.json().contacts.length, 1);
    assert.equal(found.json().contacts[0].status, "subscribed");
    const [lookup] = expectUpstream(mark, ["GET /contacts"]);
    assert.equal(lookup.query.email, "grace@example.com");

    mark = mock.requests.length;
    expectInvalid(await call("POST", routes.contacts, { json: { email: "grace@example.com" } }), "consent");
    expectInvalid(await call("POST", routes.contacts, { json: { email: "nope", consent: true } }), "email");
    expectInvalid(await call("GET", `${routes.contacts}?email=nope`), "email");
    expectInvalid(await call("GET", routes.contacts), "email");
    noUpstream(mark);
  });

  // --- inbound: the agent mailbox webhook ---
  mock.addMailbox(MAILBOX);
  let eventNumber = 0;
  const event = (messageId, over = {}) => ({
    id: `evt_${++eventNumber}`,
    type: "agent.message.received",
    createdAt: "2026-12-10T09:31:04.000Z",
    orgId: "0b7f3c1e-5a2d-4c8e-9f10-6d3e2a1b4c5d",
    data: { contactId: null, ref: null, approximate: false, detail: { mailbox: MAILBOX, messageId, folder: "inbox", from: "sender@example.net", subject: "Café order €5" } },
    ...over,
  });
  // Pretty printed and with non ASCII text: a route that parses and re-serializes the body breaks the signature.
  const post = (body, header) => call("POST", routes.webhook, { raw: body, headers: header === undefined ? {} : { "prawnwire-signature": header } });
  const signed = (body, secret = WEBHOOK_SECRET, t) => signWebhook(secret, body, t);

  await step("inbound: refuses a missing, wrong, tampered, stale or unparsable signature", async () => {
    const message = mock.deliver(MAILBOX, { from: "Sender <sender@example.net>", subject: "Café order €5", text: "Where is my order?" });
    const body = JSON.stringify(event(message.id), null, 2);
    const mark = mock.requests.length;
    assert.equal((await post(body)).status, 400, "no signature header");
    assert.equal((await post(body, "t=1,v1=00")).status, 400, "a made up signature");
    assert.equal((await post(body, signed(body, "whsec_another_secret"))).status, 400, "another secret");
    assert.equal((await post(body.replace("Café", "Cafe"), signed(body))).status, 400, "a changed body");
    assert.equal((await post(body, signed(body, WEBHOOK_SECRET, Math.floor(Date.now() / 1000) - 1000))).status, 400, "a stale timestamp");
    assert.equal((await post("not json", signed("not json"))).status, 400, "a signed body that is not JSON");
    noUpstream(mark);
  });

  await step("inbound: a good event reads the message by id and replies in thread, once", async () => {
    const message = mock.deliver(MAILBOX, { from: "Sender <sender@example.net>", subject: "Café order €5", text: "Where is my order?" });
    const body = JSON.stringify(event(message.id), null, 2);
    let mark = mock.requests.length;
    const response = await post(body, signed(body));
    assert.equal(response.status, 204, response.text);
    const [read, reply] = expectUpstream(mark, [`GET /agent-mailboxes/${mailbox}/messages/${message.id}`, `POST /agent-mailboxes/${mailbox}/messages`]);
    assert.equal(read.status, 200);
    assert.equal(reply.json.reply_to, message.id);
    assert.equal(typeof reply.json.text, "string");
    assert.ok(reply.json.text.length > 0);
    // Prawnwire delivers an event again when it did not get a 2xx. A repeat must not send a second reply.
    mark = mock.requests.length;
    assert.equal((await post(body, signed(body))).status, 204);
    noUpstream(mark);
  });

  await step("inbound: ignores other events and the mailbox's own mail", async () => {
    let mark = mock.requests.length;
    const other = JSON.stringify(event("bm9uZQ", { type: "agent.message.delivered" }));
    assert.equal((await post(other, signed(other))).status, 204);
    noUpstream(mark);

    const own = mock.deliver(MAILBOX, { from: MAILBOX, subject: "Re: Café order €5", text: "A reply we sent." });
    const body = JSON.stringify(event(own.id));
    mark = mock.requests.length;
    assert.equal((await post(body, signed(body))).status, 204);
    expectUpstream(mark, [`GET /agent-mailboxes/${mailbox}/messages/${own.id}`]);
  });

  await step("inbound: answers 500 so Prawnwire retries when the message cannot be read", async () => {
    const body = JSON.stringify(event("bm9uZQ"));
    const mark = mock.requests.length;
    const response = await post(body, signed(body));
    assert.equal(response.status, 500, response.text);
    expectUpstream(mark, [`GET /agent-mailboxes/${mailbox}/messages/bm9uZQ`]);
  });

  await step("every request to the API carried the key and the SDK's user agent", async () => {
    assert.ok(mock.requests.length > 0);
    for (const r of mock.requests) {
      assert.equal(r.headers.authorization, `Bearer ${MOCK_API_KEY}`, `${r.method} ${r.path}`);
      assert.match(r.headers["user-agent"] ?? "", /^prawnwire-node\//);
    }
  });

  await step("no response ever contained the API key or a secret", async () => {
    for (const text of seen) {
      for (const secret of [MOCK_API_KEY, WEBHOOK_SECRET, OPTIN_SECRET]) assert.ok(!text.includes(secret), `a response contained a secret: ${text.slice(0, 200)}`);
    }
  });
}

let exitCode = 1;
try {
  await run();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  exitCode = failed.length === 0 ? 0 : 1;
} catch (error) {
  console.log(`\nFAIL ${error.message}\n--- app output ---\n${output.split("\n").slice(-40).join("\n")}`);
} finally {
  await stopApp();
  await mock.close();
}
process.exit(exitCode);
