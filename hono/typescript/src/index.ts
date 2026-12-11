import { randomUUID } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PrawnwireError } from "prawnwire";
import { createClient, from, required } from "./lib/config.js";
import { handleInbound } from "./lib/inbound.js";
import { createToken, readToken, ttlSeconds } from "./lib/token.js";
import { escapeHtml, isEmail, isLine, isText } from "./lib/validate.js";

const app = new Hono();
// One client for the whole process. The API key stays on the server and is never sent to a browser.
const prawnwire = createClient();
const webhookSecret = required("PRAWNWIRE_WEBHOOK_SECRET");

/** The JSON body, or an empty object when there is none or it is not JSON. Validation then refuses it. */
const jsonBody = (c: Context): Promise<Record<string, any>> => c.req.json().catch(() => ({}));

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
function failed(c: Context, what: string, error: unknown) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  return c.json({ error: `${what.replace(/ /g, "_")}_failed` }, 502);
}

const invalid = (c: Context, fields: string[]) => c.json({ error: "invalid_request", fields }, 400);

const limit = (maxSize: number) => bodyLimit({ maxSize, onError: (c) => c.json({ error: "invalid_request" }, 413) });

app.get("/health", (c) => c.json({ status: "ok" }));

app.post("/send", limit(100_000), async (c) => {
  const { to, subject, message } = await jsonBody(c);
  const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(Boolean) as string[];
  if (bad.length) return invalid(c, bad);

  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: "hono-send",
    });
    return c.json({ id: sent.messageId }, 202);
  } catch (error) {
    return failed(c, "send", error);
  }
});

app.post("/send-batch", limit(100_000), async (c) => {
  const { recipients } = await jsonBody(c);
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 50 || !recipients.every(isEmail)) {
    return invalid(c, ["recipients"]);
  }

  try {
    const results = await prawnwire.emails.sendBatch(
      recipients.map((to: string) => ({ from: from(), to, subject: "Your weekly summary", text: "Here is what happened this week.", tag: "hono-batch" })),
    );
    // The batch call succeeds even when some messages are refused: report each one.
    return c.json({
      results: results.map((result, index) =>
        result.ok ? { to: recipients[index], status: "sent", id: result.messageId } : { to: recipients[index], status: "refused", code: result.errorCode },
      ),
    });
  } catch (error) {
    return failed(c, "send batch", error);
  }
});

app.post("/send-attachment", limit(100_000), async (c) => {
  const { to } = await jsonBody(c);
  if (!isEmail(to)) return invalid(c, ["to"]);
  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject: "Your report",
      text: "The report is attached.",
      attachments: [{ filename: "report.csv", content: Buffer.from("name,plan\nGrace Example,pro\n"), contentType: "text/csv" }],
      tag: "hono-attachment",
    });
    return c.json({ id: sent.messageId }, 202);
  } catch (error) {
    return failed(c, "send attachment", error);
  }
});

// A 1x1 PNG. Use your own logo in real mail.
const logo = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

app.post("/send-cid", limit(100_000), async (c) => {
  const { to } = await jsonBody(c);
  if (!isEmail(to)) return invalid(c, ["to"]);
  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject: "An inline image",
      html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
      text: "Our logo is shown in the HTML version of this message.",
      attachments: [{ filename: "logo.png", content: logo, contentType: "image/png", contentId: "logo" }],
      tag: "hono-cid",
    });
    return c.json({ id: sent.messageId }, 202);
  } catch (error) {
    return failed(c, "send cid", error);
  }
});

app.post("/send-unthreaded", limit(100_000), async (c) => {
  const { to, subject, message } = await jsonBody(c);
  const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(Boolean) as string[];
  if (bad.length) return invalid(c, bad);
  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject,
      text: message,
      // A value that is new for every message keeps Gmail from grouping messages with the same subject.
      headers: { "X-Entity-Ref-ID": randomUUID() },
      tag: "hono-unthreaded",
    });
    return c.json({ id: sent.messageId }, 202);
  } catch (error) {
    return failed(c, "send unthreaded", error);
  }
});

app.get("/domains", async (c) => {
  try {
    const domains = await prawnwire.domains.list();
    return c.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    return failed(c, "list domains", error);
  }
});

app.post("/double-optin/subscribe", limit(100_000), async (c) => {
  const { email, name } = await jsonBody(c);
  if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(c, ["email", "name"]);

  const token = createToken(email, name ?? null, required("DOUBLE_OPTIN_SECRET"), ttlSeconds());
  const link = `${required("APP_URL")}/double-optin/confirm?token=${encodeURIComponent(token)}`;
  try {
    await prawnwire.emails.send({
      from: from(),
      to: email,
      subject: "Confirm your subscription",
      html: `<p>Hi ${escapeHtml(name ?? "there")},</p><p><a href="${link}">Confirm your subscription</a></p>`,
      text: `Confirm your subscription: ${link}`,
      tag: "hono-double-optin",
    });
    // The same answer whether or not the address is already subscribed: the form leaks nothing.
    return c.json({ status: "confirmation_sent" }, 202);
  } catch (error) {
    return failed(c, "send confirmation", error);
  }
});

const expired = "<p>This link is not valid or has expired. Please subscribe again.</p>";

// The link in the email opens this page. It only shows a button: a mail scanner that prefetches links
// would otherwise subscribe people who never clicked.
app.get("/double-optin/confirm", (c) => {
  const token = c.req.query("token");
  if (!readToken(token, required("DOUBLE_OPTIN_SECRET"))) return c.html(expired, 400);
  return c.html(
    `<form method="post" action="/double-optin/confirm"><input type="hidden" name="token" value="${escapeHtml(String(token))}"><button>Confirm my subscription</button></form>`,
  );
});

app.post("/double-optin/confirm", limit(10_000), async (c) => {
  const form: Record<string, unknown> = await c.req.parseBody().catch(() => ({}));
  const payload = readToken(form.token, required("DOUBLE_OPTIN_SECRET"));
  if (!payload) return c.html(expired, 400);
  try {
    await prawnwire.contacts.upsert({
      email: payload.email,
      name: payload.name ?? undefined, // null would clear a name the contact already has
      // The consent statement records how this person agreed. It is kept with the contact.
      consentStatement: `Confirmed by email link on ${new Date().toISOString()}`,
      tags: ["double-opt-in"],
    });
    return c.html("<p>You are subscribed. Thank you.</p>");
  } catch (error) {
    return failed(c, "subscribe", error);
  }
});

app.post("/contacts", limit(100_000), async (c) => {
  const { email, name, consent } = await jsonBody(c);
  // Only add someone who agreed: the form must say so, and the statement says how.
  if (!isEmail(email) || consent !== true || (name !== undefined && !isLine(name, 100))) return invalid(c, ["email", "name", "consent"]);
  try {
    const { created, contact } = await prawnwire.contacts.upsert({
      email,
      name,
      consentStatement: "Ticked the newsletter box on the sign-up form",
      tags: ["newsletter"],
    });
    return c.json({ id: contact.id, status: contact.status }, created ? 201 : 200);
  } catch (error) {
    return failed(c, "add contact", error);
  }
});

app.get("/contacts", async (c) => {
  const email = c.req.query("email");
  if (!isEmail(email)) return invalid(c, ["email"]);
  try {
    const { contacts } = await prawnwire.contacts.list({ email });
    return c.json({ contacts: contacts.map(({ id, status, tags }) => ({ id, status, tags })) });
  } catch (error) {
    return failed(c, "find contact", error);
  }
});

app.post("/webhooks/prawnwire", limit(1_000_000), async (c) => {
  // text() gives the body exactly as it arrived: the signature covers those bytes.
  const rawBody = await c.req.text();
  const status = await handleInbound(prawnwire, rawBody, c.req.header("prawnwire-signature"), webhookSecret);
  return c.body(null, status as 204 | 400 | 500);
});

// Anything that slips through gets a fixed answer, never the error text.
app.onError((_error, c) => {
  console.error("unhandled error");
  return c.json({ error: "internal_error" }, 500);
});

const port = Number(process.env.PORT || 3000);
serve({ fetch: app.fetch, port }, (info) => console.log(`Listening on http://localhost:${info.port}`));
