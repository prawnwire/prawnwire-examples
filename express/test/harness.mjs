// Small helpers for test.sh: processes, free ports, assertions. No sleeps: every wait is for an event.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import net from "node:net";
import { signWebhook } from "./mock-prawnwire.mjs";

export const SECRETS = {
  key: "pw_test_mock_key",
  webhook: "whsec_test_secret_0123456789abcdef",
  optin: "test-double-opt-in-secret-0123456789",
};

export const results = { passed: 0, failed: [] };

/** Run one named check. A throw is a failure; the run goes on so one report lists everything. */
export async function check(name, fn) {
  try {
    await fn();
    results.passed += 1;
    console.log(`  ok   ${name}`);
  } catch (error) {
    results.failed.push(name);
    console.log(`  FAIL ${name}\n       ${String(error?.message ?? error).split("\n").join("\n       ")}`);
  }
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function equal(actual, expected, what) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: expected ${e}, got ${a}`);
}

export function summary() {
  console.log(`\n${results.passed} checks passed, ${results.failed.length} failed`);
  if (results.failed.length) console.log(`Failed: ${results.failed.join("; ")}`);
  return results.failed.length === 0;
}

/** A port nothing listens on now. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** The environment every example runs with. Nothing here is a real secret. */
export function baseEnv(mock, extra = {}) {
  return {
    ...process.env,
    PRAWNWIRE_API_KEY: mock.apiKey,
    PRAWNWIRE_BASE_URL: mock.baseUrl,
    EMAIL_FROM: "Ada Example <ada@example.com>",
    EMAIL_TO: "grace@example.org",
    PRAWNWIRE_WEBHOOK_SECRET: SECRETS.webhook,
    DOUBLE_OPTIN_SECRET: SECRETS.optin,
    NO_COLOR: "1",
    ...extra,
  };
}

/** Run a command to the end. Resolves with its exit code and output. */
export function run(command, args, { env, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

/** Start a long-running command and wait for `ready` to show in its output. */
export function start(command, args, { env, cwd, ready, timeoutMs = 60_000 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, cwd, stdio: ["ignore", "pipe", "pipe"] });
    const server = {
      output: "",
      stop: () =>
        new Promise((done) => {
          if (child.exitCode !== null || child.signalCode !== null) return done();
          child.once("close", () => done());
          child.kill("SIGTERM");
        }),
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${command} ${args.join(" ")} was not ready in ${timeoutMs} ms. Output:\n${server.output}`));
    }, timeoutMs);
    const onData = (chunk) => {
      server.output += chunk;
      if (ready.test(server.output)) {
        clearTimeout(timer);
        resolve(server);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      reject(new Error(`${command} exited with ${code} before it was ready. Output:\n${server.output}`));
    });
  });
}

/** A confirmation token the way the examples build it: base64url(JSON) + "." + HMAC SHA-256, base64url. */
export function makeToken(payload, secret = SECRETS.optin) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`;
}

/** An agent.message.received event for a message the mock holds. */
export function receivedEvent({ id, mailbox, messageId, from = "sender@example.net", subject = "Question about my order" }) {
  return JSON.stringify({
    id,
    type: "agent.message.received",
    createdAt: new Date().toISOString(),
    orgId: "0b7f3c1e-5a2d-4c8e-9f10-6d3e2a1b4c5d",
    data: { contactId: null, ref: null, approximate: false, detail: { mailbox, messageId, folder: "inbox", from, subject } },
  });
}

/** Create an agent mailbox in the mock and put one message in it. Returns what a webhook would point at. */
export async function seedMailbox(mock, localPart, { from = "sender@example.net" } = {}) {
  const response = await fetch(`${mock.baseUrl}/agent-mailboxes`, {
    method: "POST",
    headers: { authorization: `Bearer ${mock.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ local_part: localPart, domain: "example.com", name: "Support agent", kind: "kept" }),
  });
  assert(response.status === 201, `mailbox create answered ${response.status}`);
  const mailbox = `${localPart}@example.com`;
  const message = mock.deliver(mailbox, { from, subject: "Question about my order", text: "Where is my order?" });
  return { mailbox, messageId: message.id };
}

export { signWebhook };

/** POST a webhook body with a header and return the status. */
export async function postWebhook(url, body, header) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(header === undefined ? {} : { "prawnwire-signature": header }) },
    body,
  });
  await response.text();
  return response.status;
}

/**
 * The webhook cases every example with an inbound route must pass. `url` is the endpoint, `mock` the API mock.
 * Each case says what the API must have seen afterwards.
 */
export async function webhookChecks(mock, url, label) {
  const secret = SECRETS.webhook;
  const reqs = () => mock.requests.length;
  const local = `inbox-${crypto.randomBytes(3).toString("hex")}`;
  const { mailbox, messageId } = await seedMailbox(mock, local);
  const body = receivedEvent({ id: `evt_${local}`, mailbox, messageId });

  await check(`${label}: a bad signature is refused and the API is not called`, async () => {
    const before = reqs();
    const wrong = signWebhook("whsec_wrong_secret", body);
    equal(await postWebhook(url, body, wrong), 400, "status");
    equal(await postWebhook(url, body, undefined), 400, "status without header");
    equal(await postWebhook(url, body, "t=abc,v1=zz"), 400, "status with a malformed header");
    equal(reqs() - before, 0, "API calls");
  });

  await check(`${label}: a signature over another body is refused`, async () => {
    const before = reqs();
    const header = signWebhook(secret, body.replace("Question", "Questiom"));
    equal(await postWebhook(url, body, header), 400, "status");
    equal(reqs() - before, 0, "API calls");
  });

  await check(`${label}: an old signature is refused`, async () => {
    const before = reqs();
    const header = signWebhook(secret, body, Math.floor(Date.now() / 1000) - 3600);
    equal(await postWebhook(url, body, header), 400, "status");
    equal(reqs() - before, 0, "API calls");
  });

  await check(`${label}: a good signature reads the message and replies in thread`, async () => {
    const before = reqs();
    equal(await postWebhook(url, body, signWebhook(secret, body)), 204, "status");
    const calls = mock.since(before);
    equal(calls.length, 2, "API calls");
    equal([calls[0].method, calls[0].path], ["GET", `/agent-mailboxes/${encodeURIComponent(mailbox)}/messages/${messageId}`], "read");
    equal([calls[1].method, calls[1].path], ["POST", `/agent-mailboxes/${encodeURIComponent(mailbox)}/messages`], "reply");
    equal(calls[1].json.reply_to, messageId, "reply_to");
    assert(typeof calls[1].json.text === "string" && calls[1].json.text.includes("Question about my order"), "reply text");
    assert(calls.every((c) => c.headers.authorization === `Bearer ${mock.apiKey}`), "bearer key");
  });

  await check(`${label}: a repeated event id is answered without calling the API again`, async () => {
    const before = reqs();
    equal(await postWebhook(url, body, signWebhook(secret, body)), 204, "status");
    equal(reqs() - before, 0, "API calls");
  });

  await check(`${label}: mail from the mailbox itself is read but not answered`, async () => {
    const own = mock.deliver(mailbox, { from: mailbox, subject: "Loop", text: "I wrote this" });
    const loop = receivedEvent({ id: `evt_${local}_own`, mailbox, messageId: own.id, from: mailbox });
    const before = reqs();
    equal(await postWebhook(url, loop, signWebhook(secret, loop)), 204, "status");
    const calls = mock.since(before);
    equal(calls.map((c) => c.method), ["GET"], "calls");
  });

  await check(`${label}: another event type is acknowledged and ignored`, async () => {
    const other = JSON.stringify({ id: `evt_${local}_other`, type: "agent.message.delivered", createdAt: new Date().toISOString(), orgId: "o", data: {} });
    const before = reqs();
    equal(await postWebhook(url, other, signWebhook(secret, other)), 204, "status");
    equal(reqs() - before, 0, "API calls");
  });

  await check(`${label}: a failing API call answers 500 so Prawnwire retries`, async () => {
    const missing = receivedEvent({ id: `evt_${local}_missing`, mailbox, messageId: "bm90LWhlcmU" });
    equal(await postWebhook(url, missing, signWebhook(secret, missing)), 500, "status");
  });
}
