// Entry point of test.sh: starts the API mock, runs the Playwright suite against the built app,
// then checks that the API saw exactly the calls the suite should have caused.
//   TARGET   the built project folder (with node_modules)
import { spawn } from "node:child_process";
import path from "node:path";
import { assert, baseEnv, check, equal, freePort, summary } from "./harness.mjs";
import { startMock } from "./mock-prawnwire.mjs";

const cwd = path.resolve(process.env.TARGET ?? ".");
const mock = await startMock();
const port = await freePort();

const env = baseEnv(mock, {
  PORT: String(port),
  APP_URL: `http://127.0.0.1:${port}`,
  LINK_SECRET: "test-link-secret-0123456789abcdef",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  E2E_MAILBOX_DOMAIN: "example.com",
  PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "",
  // CI makes Playwright start its own server even when something already answers on the port.
  CI: "1",
});

const playwright = await new Promise((resolve, reject) => {
  const child = spawn(path.join(cwd, "node_modules/.bin/playwright"), ["test"], { cwd, env, stdio: "inherit" });
  child.on("error", reject);
  child.on("close", resolve);
});

console.log("\nWhat the API saw");
await check("the Playwright suite passed", async () => equal(playwright, 0, "exit code"));

const calls = (method, pattern) => mock.requests.filter((r) => r.method === method && pattern.test(r.path));
await check("every call carried the key", async () => {
  assert(mock.requests.length > 0, "no requests");
  assert(mock.requests.every((r) => r.headers.authorization === `Bearer ${mock.apiKey}`), "a call without the key");
});
await check("one throwaway mailbox per inbox test was created and deleted", async () => {
  const created = calls("POST", /^\/agent-mailboxes$/);
  equal(created.length, 4, "mailboxes created (the bad address test needs none)");
  for (const call of created) {
    equal([call.json.domain, call.json.kind, call.json.expires_in, call.json.name], ["example.com", "throwaway", 600, "Sign-in test"], "create body");
    assert(/^e2e-[0-9a-f]{8}$/.test(call.json.local_part), `local part: ${call.json.local_part}`);
  }
  equal(calls("DELETE", /^\/agent-mailboxes\/[^/]+$/).length, 4, "mailboxes deleted");
  equal(mock.mailboxes.size, 0, "mailboxes left in the mock");
});
await check("the app sent the sign-in emails to the mailbox addresses", async () => {
  const sent = calls("POST", /^\/email$/);
  equal(sent.length, 5, "emails sent");
  for (const call of sent) {
    equal([call.json.From, call.json.Subject, call.json.Tag], ["Ada Example <ada@example.com>", "Your sign-in link", "e2e-sign-in"], "message");
    assert(/^e2e-[0-9a-f]{8}@example\.com$/.test(call.json.To), `to: ${call.json.To}`);
    assert(call.json.HtmlBody.includes(`${env.APP_URL}/verify?token=`), "link in the HTML");
    assert(call.json.TextBody.includes(`${env.APP_URL}/verify?token=`), "link in the text");
  }
});
await check("the test read the mail through the API, only what arrived since it began", async () => {
  const lists = calls("GET", /^\/agent-mailboxes\/[^/]+\/messages$/);
  assert(lists.length >= 4, `list calls: ${lists.length}`);
  assert(lists.every((r) => !Number.isNaN(Date.parse(r.query.since))), "a list call without a since time");
  assert(calls("GET", /^\/agent-mailboxes\/[^/]+\/messages\/[^/]+$/).length >= 4, "message reads");
});

await mock.close();
const ok = summary();
process.exit(ok ? 0 : 1);
