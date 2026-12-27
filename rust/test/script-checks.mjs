// The checks for the standalone example scripts: each one runs as a real process against the API mock.
import { SECRETS, assert, baseEnv, check, equal, freePort, makeToken, run, start, webhookChecks } from "./harness.mjs";

/**
 * @param runner  the command that runs a built program inside the Rust container (test/in-container.sh)
 */
export async function scriptChecks({ mock, cwd, runner }) {
  const appPort = await freePort();
  const env = baseEnv(mock, { APP_URL: `http://localhost:${appPort}` });
  // Cargo builds each example to target/debug/examples/<name with underscores>.
  const script = (name) => `target/debug/examples/${name.replaceAll("-", "_")}`;
  /** Run an example and return its result plus the requests it caused. */
  const example = async (name, args = []) => {
    const before = mock.requests.length;
    const result = await run(runner, [script(name), ...args], { env, cwd });
    return { ...result, calls: mock.since(before) };
  };
  const ok = (result, what) => equal(result.code, 0, `${what} exit code (stderr: ${result.stderr.trim()})`);

  await check("basic-send sends one message", async () => {
    const r = await example("basic-send");
    ok(r, "basic-send");
    equal(r.calls.length, 1, "API calls");
    const [call] = r.calls;
    equal([call.method, call.path], ["POST", "/email"], "request");
    equal(call.headers.authorization, `Bearer ${mock.apiKey}`, "bearer key");
    equal(call.headers["content-type"], "application/json", "content type");
    assert(/^prawnwire-rust\//.test(call.headers["user-agent"] ?? ""), "user agent");
    equal([call.json.From, call.json.To, call.json.Tag], ["Ada Example <ada@example.com>", "grace@example.org", "basic-send"], "fields");
    assert(call.json.HtmlBody && call.json.TextBody, "both bodies");
    assert(r.stdout.includes("Queued message"), "prints the message id");
  });

  await check("a refused send exits non zero and prints status and code, not the key", async () => {
    const before = mock.requests.length;
    const r = await run(runner, [script("basic-send")], { env: { ...env, EMAIL_TO: "refused@example.org" }, cwd });
    equal(r.code, 1, "exit code");
    assert(/422 406/.test(r.stderr), `stderr: ${r.stderr}`);
    assert(!(r.stdout + r.stderr).includes(mock.apiKey), "key not printed");
    equal(mock.requests.length - before, 1, "API calls");
  });

  await check("batch-send reports the sent and the refused message", async () => {
    const r = await example("batch-send");
    ok(r, "batch-send");
    equal(r.calls.length, 1, "API calls");
    equal([r.calls[0].method, r.calls[0].path], ["POST", "/email/batch"], "request");
    equal(r.calls[0].json.map((m) => m.To), ["grace@example.org", "not-an-address"], "messages");
    assert(r.stdout.includes("sent     grace@example.org") && r.stdout.includes("refused  not-an-address code 300"), r.stdout);
    assert(r.stdout.includes("1 sent, 1 refused"), "summary");
  });

  await check("with-attachments attaches two files", async () => {
    const r = await example("with-attachments");
    ok(r, "with-attachments");
    const names = r.calls[0].json.Attachments.map((a) => a.Name);
    equal(names, ["report.csv", "Cargo.toml"], "attachment names");
    equal(Buffer.from(r.calls[0].json.Attachments[0].Content, "base64").toString().split("\n")[0], "name,plan", "csv content");
    assert(Buffer.from(r.calls[0].json.Attachments[1].Content, "base64").toString().includes("[package]"), "file read from disk");
  });

  await check("with-cid-attachments sends an inline image", async () => {
    const r = await example("with-cid-attachments");
    ok(r, "with-cid-attachments");
    const [attachment] = r.calls[0].json.Attachments;
    equal([attachment.Name, attachment.ContentID, attachment.ContentType], ["logo.png", "logo", "image/png"], "attachment");
    assert(r.calls[0].json.HtmlBody.includes("cid:logo"), "html points at the cid");
    equal(Buffer.from(attachment.Content, "base64").subarray(1, 4).toString(), "PNG", "png bytes");
  });

  await check("domains lists the domains", async () => {
    const r = await example("domains");
    ok(r, "domains");
    equal([r.calls[0].method, r.calls[0].path], ["GET", "/domains"], "request");
    assert(r.stdout.includes("example.com") && r.stdout.includes("verified"), r.stdout);
  });

  await check("prevent-threading sends two messages with different X-Entity-Ref-ID values", async () => {
    const r = await example("prevent-threading");
    ok(r, "prevent-threading");
    equal(r.calls.length, 2, "API calls");
    const ids = r.calls.map((c) => c.json.Headers.find((h) => h.Name === "X-Entity-Ref-ID")?.Value);
    assert(ids.every((id) => /^[0-9a-f-]{36}$/.test(id ?? "")) && ids[0] !== ids[1], `ids: ${ids}`);
    equal(r.calls[0].json.Subject, r.calls[1].json.Subject, "same subject");
  });

  let token;
  await check("double-optin-subscribe emails a signed link and adds nobody", async () => {
    const r = await example("double-optin-subscribe", ["grace@example.org", "Grace Example"]);
    ok(r, "double-optin-subscribe");
    equal(r.calls.length, 1, "API calls");
    equal([r.calls[0].path, r.calls[0].json.To], ["/email", "grace@example.org"], "email");
    const link = r.calls[0].json.TextBody.match(/https?:\/\/\S+/)?.[0];
    assert(link?.startsWith(`http://localhost:${appPort}/double-optin/confirm?token=`), `link: ${link}`);
    token = new URL(link).searchParams.get("token");
    const payload = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString());
    equal([payload.email, payload.name], ["grace@example.org", "Grace Example"], "payload");
    const lifetime = payload.exp - Math.floor(Date.now() / 1000);
    assert(lifetime > 3500 && lifetime <= 3600, `expiry in ${lifetime} s`);
    const bad = await run(runner, [script("double-optin-subscribe"), "nope"], { env, cwd });
    equal(bad.code, 1, "bad address exit code");
  });

  await check("double-optin-confirm adds the contact with a consent statement", async () => {
    const r = await example("double-optin-confirm", [token]);
    ok(r, "double-optin-confirm");
    equal(r.calls.length, 1, "API calls");
    equal([r.calls[0].method, r.calls[0].path], ["POST", "/contacts"], "request");
    equal([r.calls[0].json.email, r.calls[0].json.name], ["grace@example.org", "Grace Example"], "contact");
    assert(/^Confirmed by email link on \d{4}-/.test(r.calls[0].json.consent_statement), "consent statement");
    assert(r.stdout.includes("Subscribed grace@example.org"), r.stdout);
  });

  await check("double-optin-confirm refuses expired, tampered and wrong-key tokens", async () => {
    const soon = Math.floor(Date.now() / 1000);
    const tokens = [
      makeToken({ email: "x@example.org", name: null, exp: soon - 1 }),
      token.replace(/.$/, (c) => (c === "A" ? "B" : "A")),
      makeToken({ email: "x@example.org", name: null, exp: soon + 600 }, "another-secret"),
      "garbage",
    ];
    for (const bad of tokens) {
      const r = await example("double-optin-confirm", [bad]);
      equal(r.code, 1, "exit code");
      equal(r.calls.length, 0, "API calls");
    }
  });

  await check("newsletter-contacts upserts with consent, then looks the contact up", async () => {
    const r = await example("newsletter-contacts", ["fan@example.org"]);
    ok(r, "newsletter-contacts");
    equal(r.calls.length, 2, "API calls");
    equal([r.calls[0].method, r.calls[0].path], ["POST", "/contacts"], "upsert");
    equal(r.calls[0].json.consent_statement, "Ticked the newsletter box at checkout", "consent");
    equal(r.calls[0].json.tags, ["customer"], "tags");
    equal([r.calls[1].method, r.calls[1].path, r.calls[1].query], ["GET", "/contacts", { email: "fan@example.org" }], "lookup");
    assert(r.stdout.includes("Found 1 contact(s). Tags: customer"), r.stdout);
  });

  await check("with-template sends one template message", async () => {
    const r = await example("with-template");
    ok(r, "with-template");
    equal(r.calls.length, 1, "API calls");
    equal([r.calls[0].method, r.calls[0].path], ["POST", "/email/withTemplate"], "request");
    equal([r.calls[0].json.TemplateAlias, r.calls[0].json.TemplateModel.receipt_id, r.calls[0].json.Tag], ["receipt", "R-1042", "with-template"], "template");
    assert(r.stdout.includes("Queued message"), r.stdout);
  });

  await check("events records one event for a contact, with an idempotency key", async () => {
    const r = await example("events", ["fan@example.org"]);
    ok(r, "events");
    equal(r.calls.length, 1, "API calls");
    equal([r.calls[0].method, r.calls[0].path], ["POST", "/events"], "request");
    equal([r.calls[0].json.name, r.calls[0].json.email, r.calls[0].json.properties.plan], ["plan_upgraded", "fan@example.org", "pro"], "event");
    equal(r.calls[0].headers["idempotency-key"], "plan-upgraded-fan@example.org", "idempotency key");
    assert(r.stdout.includes("Recorded plan_upgraded for contact"), r.stdout);
  });

  const port = await freePort();
  const server = await start(runner, [script("inbound")], { env: { ...env, PORT: String(port) }, cwd, ready: /Listening on/ });
  try {
    await webhookChecks(mock, `http://127.0.0.1:${port}/webhooks/prawnwire`, "inbound script");
    await check("inbound script answers other paths with 404", async () => {
      equal((await fetch(`http://127.0.0.1:${port}/nope`, { method: "POST" })).status, 404, "status");
    });
  } finally {
    await server.stop();
  }
  await check("inbound script never printed the secrets", async () => {
    assert(!server.output.includes(SECRETS.key) && !server.output.includes(SECRETS.webhook), "output holds a secret");
  });
}
