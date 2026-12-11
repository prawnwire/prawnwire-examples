import { randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import { PrawnwireError } from "prawnwire";
import { createClient, from, required } from "./lib/config.js";
import { handleInbound } from "./lib/inbound.js";
import { createToken, readToken, ttlSeconds } from "./lib/token.js";
import { escapeHtml, isEmail, isLine, isText } from "./lib/validate.js";

const app = express();
// One client for the whole process. The API key stays on the server and is never sent to a browser.
const prawnwire = createClient();
const webhookSecret = required("PRAWNWIRE_WEBHOOK_SECRET");

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
function failed(res: Response, what: string, error: unknown, status = 502) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  res.status(status).json({ error: `${what.replace(/ /g, "_")}_failed` });
}

const invalid = (res: Response, fields: string[]) => res.status(400).json({ error: "invalid_request", fields });

// The webhook route comes before express.json(): it needs the body as the raw bytes Prawnwire signed.
app.post("/webhooks/prawnwire", express.raw({ type: "*/*", limit: "1mb" }), async (req: Request, res: Response) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
  const status = await handleInbound(prawnwire, rawBody, req.get("prawnwire-signature"), webhookSecret);
  res.sendStatus(status);
});

app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/send", async (req, res) => {
  const { to, subject, message } = req.body ?? {};
  const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(Boolean) as string[];
  if (bad.length) return invalid(res, bad);

  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: "express-send",
    });
    res.status(202).json({ id: sent.messageId });
  } catch (error) {
    failed(res, "send", error);
  }
});

app.post("/send-batch", async (req, res) => {
  const { recipients } = req.body ?? {};
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 50 || !recipients.every(isEmail)) {
    return invalid(res, ["recipients"]);
  }

  try {
    const results = await prawnwire.emails.sendBatch(
      recipients.map((to: string) => ({ from: from(), to, subject: "Your weekly summary", text: "Here is what happened this week.", tag: "express-batch" })),
    );
    // The batch call succeeds even when some messages are refused: report each one.
    res.json({
      results: results.map((result, index) =>
        result.ok ? { to: recipients[index], status: "sent", id: result.messageId } : { to: recipients[index], status: "refused", code: result.errorCode },
      ),
    });
  } catch (error) {
    failed(res, "send batch", error);
  }
});

app.post("/send-attachment", async (req, res) => {
  const { to } = req.body ?? {};
  if (!isEmail(to)) return invalid(res, ["to"]);
  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject: "Your report",
      text: "The report is attached.",
      attachments: [{ filename: "report.csv", content: Buffer.from("name,plan\nGrace Example,pro\n"), contentType: "text/csv" }],
      tag: "express-attachment",
    });
    res.status(202).json({ id: sent.messageId });
  } catch (error) {
    failed(res, "send attachment", error);
  }
});

// A 1x1 PNG. Use your own logo in real mail.
const logo = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

app.post("/send-cid", async (req, res) => {
  const { to } = req.body ?? {};
  if (!isEmail(to)) return invalid(res, ["to"]);
  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject: "An inline image",
      html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
      text: "Our logo is shown in the HTML version of this message.",
      attachments: [{ filename: "logo.png", content: logo, contentType: "image/png", contentId: "logo" }],
      tag: "express-cid",
    });
    res.status(202).json({ id: sent.messageId });
  } catch (error) {
    failed(res, "send cid", error);
  }
});

app.post("/send-unthreaded", async (req, res) => {
  const { to, subject, message } = req.body ?? {};
  const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(Boolean) as string[];
  if (bad.length) return invalid(res, bad);
  try {
    const sent = await prawnwire.emails.send({
      from: from(),
      to,
      subject,
      text: message,
      // A value that is new for every message keeps Gmail from grouping messages with the same subject.
      headers: { "X-Entity-Ref-ID": randomUUID() },
      tag: "express-unthreaded",
    });
    res.status(202).json({ id: sent.messageId });
  } catch (error) {
    failed(res, "send unthreaded", error);
  }
});

app.get("/domains", async (_req, res) => {
  try {
    const domains = await prawnwire.domains.list();
    res.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    failed(res, "list domains", error);
  }
});

app.post("/double-optin/subscribe", async (req, res) => {
  const { email, name } = req.body ?? {};
  if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(res, ["email", "name"]);

  const token = createToken(email, name ?? null, required("DOUBLE_OPTIN_SECRET"), ttlSeconds());
  const link = `${required("APP_URL")}/double-optin/confirm?token=${encodeURIComponent(token)}`;
  try {
    await prawnwire.emails.send({
      from: from(),
      to: email,
      subject: "Confirm your subscription",
      html: `<p>Hi ${escapeHtml(name ?? "there")},</p><p><a href="${link}">Confirm your subscription</a></p>`,
      text: `Confirm your subscription: ${link}`,
      tag: "express-double-optin",
    });
    // The same answer whether or not the address is already subscribed: the form leaks nothing.
    res.status(202).json({ status: "confirmation_sent" });
  } catch (error) {
    failed(res, "send confirmation", error);
  }
});

// The link in the email opens this page. It only shows a button: a mail scanner that prefetches links
// would otherwise subscribe people who never clicked.
app.get("/double-optin/confirm", (req, res) => {
  const token = req.query.token;
  if (!readToken(token, required("DOUBLE_OPTIN_SECRET"))) {
    return res.status(400).type("html").send("<p>This link is not valid or has expired. Please subscribe again.</p>");
  }
  res
    .type("html")
    .send(
      `<form method="post" action="/double-optin/confirm"><input type="hidden" name="token" value="${escapeHtml(String(token))}"><button>Confirm my subscription</button></form>`,
    );
});

app.post("/double-optin/confirm", async (req, res) => {
  const payload = readToken(req.body?.token, required("DOUBLE_OPTIN_SECRET"));
  if (!payload) return res.status(400).type("html").send("<p>This link is not valid or has expired. Please subscribe again.</p>");
  try {
    await prawnwire.contacts.upsert({
      email: payload.email,
      name: payload.name ?? undefined, // null would clear a name the contact already has
      // The consent statement records how this person agreed. It is kept with the contact.
      consentStatement: `Confirmed by email link on ${new Date().toISOString()}`,
      tags: ["double-opt-in"],
    });
    res.type("html").send("<p>You are subscribed. Thank you.</p>");
  } catch (error) {
    failed(res, "subscribe", error);
  }
});

app.post("/contacts", async (req, res) => {
  const { email, name, consent } = req.body ?? {};
  // Only add someone who agreed: the form must say so, and the statement says how.
  if (!isEmail(email) || consent !== true || (name !== undefined && !isLine(name, 100))) return invalid(res, ["email", "name", "consent"]);
  try {
    const { created, contact } = await prawnwire.contacts.upsert({
      email,
      name,
      consentStatement: "Ticked the newsletter box on the sign-up form",
      tags: ["newsletter"],
    });
    res.status(created ? 201 : 200).json({ id: contact.id, status: contact.status });
  } catch (error) {
    failed(res, "add contact", error);
  }
});

app.get("/contacts", async (req, res) => {
  const { email } = req.query;
  if (!isEmail(email)) return invalid(res, ["email"]);
  try {
    const { contacts } = await prawnwire.contacts.list({ email });
    res.json({ contacts: contacts.map(({ id, status, tags }) => ({ id, status, tags })) });
  } catch (error) {
    failed(res, "find contact", error);
  }
});

// Anything that slips through (such as a body that is not JSON) gets a fixed answer, never the error text.
app.use((error: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  const status = error.status && error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error("unhandled error");
  res.status(status).json({ error: status === 500 ? "internal_error" : "invalid_request" });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Listening on http://localhost:${port}`));
