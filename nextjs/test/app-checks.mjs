// The checks for an app's routes, run against a started app and the API mock.
import { SECRETS, assert, check, equal, makeToken, webhookChecks } from "./harness.mjs";

const json = (body) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const authOk = (call, mock) => equal(call.headers.authorization, `Bearer ${mock.apiKey}`, "bearer key");

/**
 * @param mock      the running API mock
 * @param base      the app's URL, no trailing slash
 * @param prefix    where the JSON routes live: "" or "/api"
 * @param confirmPost where the confirmation form posts to
 * @param invalidPageStatus what the confirmation page answers for a bad token (a Next.js page answers 200 and says so)
 * @param escapedName how the confirmation email's HTML spells the name `Ada <Fan>`
 * @param leaked    every text the app produced (responses, logs): none may hold the API key
 */
export async function appChecks({ mock, base, prefix = "", confirmPost = "/double-optin/confirm", invalidPageStatus = 400, escapedName = "Ada &#60;Fan&#62;", leaked, logs }) {
  const url = (path) => `${base}${prefix}${path}`;
  /** Fetch, remember the text for the leak check, return { status, text, body }. */
  const call = async (path, init, { raw = false } = {}) => {
    const response = await fetch(raw ? `${base}${path}` : url(path), init);
    const text = await response.text();
    leaked.push(text);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    return { status: response.status, text, body };
  };
  /** The requests the API saw while `fn` ran. */
  const during = async (fn) => {
    const before = mock.requests.length;
    const value = await fn();
    return { value, calls: mock.since(before) };
  };

  await check("GET /health answers ok", async () => {
    const { value } = await during(() => call("/health"));
    equal(value.status, 200, "status");
  });

  await check("POST /send sends one message", async () => {
    const { value, calls } = await during(() => call("/send", json({ to: "grace@example.org", subject: "Hello", message: "Hi <b>there</b> & welcome" })));
    equal(value.status, 202, "status");
    assert(typeof value.body.id === "string", "answer has an id");
    equal(calls.length, 1, "API calls");
    equal([calls[0].method, calls[0].path], ["POST", "/email"], "request");
    authOk(calls[0], mock);
    equal(calls[0].json.From, "Ada Example <ada@example.com>", "From");
    equal(calls[0].json.To, "grace@example.org", "To");
    equal(calls[0].json.Subject, "Hello", "Subject");
    equal(calls[0].json.TextBody, "Hi <b>there</b> & welcome", "TextBody");
    assert(calls[0].json.HtmlBody.includes("&#60;b&#62;there"), "HtmlBody escapes the message");
  });

  await check("POST /send refuses bad input before calling the API", async () => {
    const bad = [
      { to: "not-an-email", subject: "Hello", message: "Hi" },
      { to: "grace@example.org", subject: "Line\r\nBcc: x@example.net", message: "Hi" },
      { to: "grace@example.org", subject: "Hello", message: "" },
      {},
    ];
    const { calls } = await during(async () => {
      for (const body of bad) equal((await call("/send", json(body))).status, 400, `status for ${JSON.stringify(body)}`);
      const notJson = await call("/send", { method: "POST", headers: { "content-type": "application/json" }, body: "{oops" });
      equal(notJson.status, 400, "status for a body that is not JSON");
      assert(!/SyntaxError|oops|at /.test(notJson.text), "no parser text in the answer");
    });
    equal(calls.length, 0, "API calls");
  });

  await check("POST /send hides the API's refusal text from the caller", async () => {
    const { value } = await during(() => call("/send", json({ to: "refused@example.org", subject: "Hello", message: "Hi" })));
    equal(value.status, 502, "status");
    assert(!/inactive|406|ErrorCode|pw_test/.test(value.text), `answer leaks details: ${value.text}`);
  });

  await check("POST /send-batch reports each message of a mixed batch", async () => {
    const recipients = ["grace@example.org", "refused@example.org", "linus@example.org"];
    const { value, calls } = await during(() => call("/send-batch", json({ recipients })));
    equal(value.status, 200, "status");
    equal(value.body.results.map((r) => [r.to, r.status]), [["grace@example.org", "sent"], ["refused@example.org", "refused"], ["linus@example.org", "sent"]], "results");
    equal(value.body.results[1].code, 406, "refusal code");
    equal(calls.length, 1, "API calls");
    equal([calls[0].method, calls[0].path], ["POST", "/email/batch"], "request");
    equal(calls[0].json.map((m) => m.To), recipients, "batch order");
    equal((await call("/send-batch", json({ recipients: [] }))).status, 400, "empty batch");
  });

  await check("POST /send-template sends a message with a template and its values", async () => {
    const { value, calls } = await during(() => call("/send-template", json({ to: "grace@example.org", name: "Grace", receiptId: "R-1042" })));
    equal(value.status, 202, "status");
    equal([calls[0].method, calls[0].path], ["POST", "/email/withTemplate"], "request");
    equal([calls[0].json.TemplateAlias, calls[0].json.TemplateModel], ["receipt", { name: "Grace", receipt_id: "R-1042" }], "template");
    const refused = await during(() => call("/send-template", json({ to: "nope", name: "Grace", receiptId: "R-1" })));
    equal([refused.value.status, refused.calls.length], [400, 0], "a bad address is refused before the API");
  });

  await check("POST /events records an event for a contact", async () => {
    const { value, calls } = await during(() => call("/events", json({ email: "fan@example.org", plan: "pro" })));
    equal(value.status, 201, "status");
    equal([calls[0].method, calls[0].path], ["POST", "/events"], "request");
    equal([calls[0].json.name, calls[0].json.email, calls[0].json.properties], ["plan_upgraded", "fan@example.org", { plan: "pro" }], "event");
    const refused = await during(() => call("/events", json({ email: "nope", plan: "pro" })));
    equal([refused.value.status, refused.calls.length], [400, 0], "a bad address is refused before the API");
  });

  await check("POST /send-attachment attaches a file", async () => {
    const { value, calls } = await during(() => call("/send-attachment", json({ to: "grace@example.org" })));
    equal(value.status, 202, "status");
    const [attachment] = calls[0].json.Attachments;
    equal([attachment.Name, attachment.ContentType], ["report.csv", "text/csv"], "attachment");
    equal(Buffer.from(attachment.Content, "base64").toString(), "name,plan\nGrace Example,pro\n", "content");
    assert(attachment.ContentID === undefined, "not inline");
  });

  await check("POST /send-cid sends an inline image the HTML points at", async () => {
    const { value, calls } = await during(() => call("/send-cid", json({ to: "grace@example.org" })));
    equal(value.status, 202, "status");
    const [attachment] = calls[0].json.Attachments;
    equal([attachment.Name, attachment.ContentID, attachment.ContentType], ["logo.png", "logo", "image/png"], "attachment");
    assert(calls[0].json.HtmlBody.includes('src="cid:logo"'), "HTML references cid:logo");
  });

  await check("POST /send-unthreaded gives every message its own X-Entity-Ref-ID", async () => {
    const message = { to: "grace@example.org", subject: "Alert", message: "Something happened" };
    const { value, calls } = await during(async () => [await call("/send-unthreaded", json(message)), await call("/send-unthreaded", json(message))]);
    equal(value.map((v) => v.status), [202, 202], "statuses");
    const ids = calls.map((c) => c.json.Headers.find((h) => h.Name === "X-Entity-Ref-ID")?.Value);
    assert(ids.every((id) => /^[0-9a-f-]{36}$/.test(id ?? "")), `header values: ${ids}`);
    assert(ids[0] !== ids[1], "values differ");
  });

  await check("GET /domains lists the domains without internals", async () => {
    const { value, calls } = await during(() => call("/domains"));
    equal(value.status, 200, "status");
    equal(value.body.domains[0], { domain: "example.com", status: "verified" }, "first domain");
    equal([calls[0].method, calls[0].path], ["GET", "/domains"], "request");
  });

  await check("double opt-in: subscribe, page, confirm adds the contact with consent", async () => {
    const email = "ada.fan@example.org";
    const first = await during(() => call("/double-optin/subscribe", json({ email, name: "Ada <Fan>" })));
    equal(first.value.status, 202, "subscribe status");
    equal(first.calls.length, 1, "subscribe sends one email and adds nobody");
    equal([first.calls[0].method, first.calls[0].path, first.calls[0].json.To], ["POST", "/email", email], "confirmation email");
    const link = first.calls[0].json.TextBody.match(/https?:\/\/\S+/)?.[0];
    assert(link && link.includes("/double-optin/confirm?token="), `link in the email: ${link}`);
    assert(first.calls[0].json.HtmlBody.includes(escapedName), `name is escaped in the HTML: ${first.calls[0].json.HtmlBody}`);
    const token = new URL(link).searchParams.get("token");

    // The page lives at the link in the email, not under the JSON prefix.
    const pageUrl = new URL(link);
    const page = await during(async () => {
      const response = await fetch(`${base}${pageUrl.pathname}${pageUrl.search}`);
      const text = await response.text();
      leaked.push(text);
      return { status: response.status, text };
    });
    equal(page.value.status, 200, "page status");
    assert(/<form[^>]*method="post"/i.test(page.value.text) && page.value.text.includes(token), "page holds a form with the token");
    equal(page.calls.length, 0, "opening the page adds nobody");

    const confirmed = await during(async () => {
      const response = await fetch(`${base}${confirmPost}`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      });
      leaked.push(await response.text());
      return response.status;
    });
    equal(confirmed.value, 200, "confirm status");
    equal(confirmed.calls.length, 1, "confirm calls the API once");
    const [upsert] = confirmed.calls;
    equal([upsert.method, upsert.path], ["POST", "/contacts"], "request");
    equal(upsert.json.email, email, "email");
    equal(upsert.json.name, "Ada <Fan>", "name");
    assert(/^Confirmed by email link on \d{4}-\d\d-\d\dT/.test(upsert.json.consent_statement), `consent statement: ${upsert.json.consent_statement}`);
  });

  await check("double opt-in: tampered, expired and unsigned tokens add nobody", async () => {
    const good = makeToken({ email: "late@example.org", name: null, exp: Math.floor(Date.now() / 1000) + 600 });
    const expired = makeToken({ email: "late@example.org", name: null, exp: Math.floor(Date.now() / 1000) - 5 });
    const tampered = good.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
    const forged = makeToken({ email: "late@example.org", name: null, exp: Math.floor(Date.now() / 1000) + 600 }, "another-secret");
    const { calls } = await during(async () => {
      for (const token of [expired, tampered, forged, "garbage", ""]) {
        const get = await fetch(`${base}/double-optin/confirm?token=${encodeURIComponent(token)}`);
        const getText = await get.text();
        leaked.push(getText);
        equal(get.status, invalidPageStatus, `GET status for ${token.slice(0, 12)}`);
        assert(!getText.includes("<form") && getText.includes("not valid"), "the page offers no button");
        const post = await fetch(`${base}${confirmPost}`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }),
        });
        leaked.push(await post.text());
        equal(post.status, 400, `POST status for ${token.slice(0, 12)}`);
      }
    });
    equal(calls.length, 0, "API calls");
  });

  await check("double opt-in without a name sends no name, so an existing name is not cleared", async () => {
    const token = makeToken({ email: "noname@example.org", name: null, exp: Math.floor(Date.now() / 1000) + 600 });
    const { value, calls } = await during(async () => {
      const response = await fetch(`${base}${confirmPost}`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      });
      leaked.push(await response.text());
      return response.status;
    });
    equal(value, 200, "status");
    equal(calls.length, 1, "API calls");
    assert(!("name" in calls[0].json), `the body names the contact: ${calls[0].raw}`);
  });

  await check("POST /contacts needs consent and adds a contact; GET /contacts finds it", async () => {
    const email = "newsletter.fan@example.org";
    const refused = await during(() => call("/contacts", json({ email, consent: false })));
    equal(refused.value.status, 400, "status without consent");
    equal(refused.calls.length, 0, "API calls without consent");
    const added = await during(() => call("/contacts", json({ email, name: "Fan", consent: true })));
    equal(added.value.status, 201, "status");
    equal(added.calls[0].path, "/contacts", "request");
    assert(added.calls[0].json.consent_statement, "consent statement sent");
    equal(added.calls[0].json.email, email, "email");
    const found = await during(() => call(`/contacts?email=${encodeURIComponent(email)}`));
    equal(found.value.status, 200, "lookup status");
    equal(found.value.body.contacts.length, 1, "contacts found");
    equal(found.calls[0].query, { email }, "lookup query");
  });

  await webhookChecks(mock, url("/webhooks/prawnwire"), "app webhook");

  await check("neither the API key nor the webhook secret shows in any answer or log", async () => {
    const everything = [...leaked, logs()].join("\n");
    assert(!everything.includes(SECRETS.key), "API key leaked");
    assert(!everything.includes(SECRETS.webhook), "webhook secret leaked");
    assert(!everything.includes(SECRETS.optin), "link secret leaked");
  });
}
