import { randomUUID } from "node:crypto";
import { PrawnwireError } from "prawnwire";
import { createClient, from, required } from "./lib/config.js";
import { handleInbound } from "./lib/inbound.js";
import { createToken, readToken, ttlSeconds } from "./lib/token.js";
import { escapeHtml, isEmail, isLine, isText } from "./lib/validate.js";

// One client for the whole process. The API key stays on the server and is never sent to a browser.
const prawnwire = createClient();
const webhookSecret = required("PRAWNWIRE_WEBHOOK_SECRET");

/** The JSON body, or an empty object when there is none or it is not JSON. Validation then refuses it. */
const jsonBody = (request) => request.json().catch(() => ({}));

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
function failed(what, error) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  return Response.json({ error: `${what.replace(/ /g, "_")}_failed` }, { status: 502 });
}

const invalid = (fields) => Response.json({ error: "invalid_request", fields }, { status: 400 });
const html = (body, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
const expired = "<p>This link is not valid or has expired. Please subscribe again.</p>";

// A 1x1 PNG. Use your own logo in real mail.
const logo = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

const server = Bun.serve({
  port: Number(process.env.PORT || 3000),
  maxRequestBodySize: 1_000_000,

  routes: {
    "/health": Response.json({ status: "ok" }),

    "/send": {
      POST: async (request) => {
        const { to, subject, message } = await jsonBody(request);
        const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(
          Boolean,
        );
        if (bad.length) return invalid(bad);

        try {
          const sent = await prawnwire.emails.send({
            from: from(),
            to,
            subject,
            html: `<p>${escapeHtml(message)}</p>`,
            text: message,
            tag: "bun-send",
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed("send", error);
        }
      },
    },

    "/send-batch": {
      POST: async (request) => {
        const { recipients } = await jsonBody(request);
        if (
          !Array.isArray(recipients) ||
          recipients.length < 1 ||
          recipients.length > 50 ||
          !recipients.every(isEmail)
        ) {
          return invalid(["recipients"]);
        }

        try {
          const results = await prawnwire.emails.sendBatch(
            recipients.map((to) => ({
              from: from(),
              to,
              subject: "Your weekly summary",
              text: "Here is what happened this week.",
              tag: "bun-batch",
            })),
          );
          // The batch call succeeds even when some messages are refused: report each one.
          return Response.json({
            results: results.map((result, index) =>
              result.ok
                ? { to: recipients[index], status: "sent", id: result.messageId }
                : { to: recipients[index], status: "refused", code: result.errorCode },
            ),
          });
        } catch (error) {
          return failed("send batch", error);
        }
      },
    },

    "/send-attachment": {
      POST: async (request) => {
        const { to } = await jsonBody(request);
        if (!isEmail(to)) return invalid(["to"]);
        try {
          const sent = await prawnwire.emails.send({
            from: from(),
            to,
            subject: "Your report",
            text: "The report is attached.",
            attachments: [
              {
                filename: "report.csv",
                content: Buffer.from("name,plan\nGrace Example,pro\n"),
                contentType: "text/csv",
              },
            ],
            tag: "bun-attachment",
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed("send attachment", error);
        }
      },
    },

    "/send-cid": {
      POST: async (request) => {
        const { to } = await jsonBody(request);
        if (!isEmail(to)) return invalid(["to"]);
        try {
          const sent = await prawnwire.emails.send({
            from: from(),
            to,
            subject: "An inline image",
            html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
            text: "Our logo is shown in the HTML version of this message.",
            attachments: [{ filename: "logo.png", content: logo, contentType: "image/png", contentId: "logo" }],
            tag: "bun-cid",
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed("send cid", error);
        }
      },
    },

    "/send-unthreaded": {
      POST: async (request) => {
        const { to, subject, message } = await jsonBody(request);
        const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(
          Boolean,
        );
        if (bad.length) return invalid(bad);
        try {
          const sent = await prawnwire.emails.send({
            from: from(),
            to,
            subject,
            text: message,
            // A value that is new for every message keeps Gmail from grouping messages with the same subject.
            headers: { "X-Entity-Ref-ID": randomUUID() },
            tag: "bun-unthreaded",
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed("send unthreaded", error);
        }
      },
    },

    "/domains": {
      GET: async () => {
        try {
          const domains = await prawnwire.domains.list();
          return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
        } catch (error) {
          return failed("list domains", error);
        }
      },
    },

    "/double-optin/subscribe": {
      POST: async (request) => {
        const { email, name } = await jsonBody(request);
        if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(["email", "name"]);

        const token = createToken(email, name ?? null, required("DOUBLE_OPTIN_SECRET"), ttlSeconds());
        const link = `${required("APP_URL")}/double-optin/confirm?token=${encodeURIComponent(token)}`;
        try {
          await prawnwire.emails.send({
            from: from(),
            to: email,
            subject: "Confirm your subscription",
            html: `<p>Hi ${escapeHtml(name ?? "there")},</p><p><a href="${link}">Confirm your subscription</a></p>`,
            text: `Confirm your subscription: ${link}`,
            tag: "bun-double-optin",
          });
          // The same answer whether or not the address is already subscribed: the form leaks nothing.
          return Response.json({ status: "confirmation_sent" }, { status: 202 });
        } catch (error) {
          return failed("send confirmation", error);
        }
      },
    },

    "/double-optin/confirm": {
      // The link in the email opens this page. It only shows a button: a mail scanner that prefetches links
      // would otherwise subscribe people who never clicked.
      GET: (request) => {
        const token = new URL(request.url).searchParams.get("token");
        if (!readToken(token, required("DOUBLE_OPTIN_SECRET"))) return html(expired, 400);
        return html(
          `<form method="post" action="/double-optin/confirm"><input type="hidden" name="token" value="${escapeHtml(String(token))}"><button>Confirm my subscription</button></form>`,
        );
      },
      POST: async (request) => {
        const form = await request.formData().catch(() => new FormData());
        const payload = readToken(form.get("token"), required("DOUBLE_OPTIN_SECRET"));
        if (!payload) return html(expired, 400);
        try {
          await prawnwire.contacts.upsert({
            email: payload.email,
            name: payload.name ?? undefined, // null would clear a name the contact already has
            // The consent statement records how this person agreed. It is kept with the contact.
            consentStatement: `Confirmed by email link on ${new Date().toISOString()}`,
            tags: ["double-opt-in"],
          });
          return html("<p>You are subscribed. Thank you.</p>");
        } catch (error) {
          return failed("subscribe", error);
        }
      },
    },

    "/contacts": {
      POST: async (request) => {
        const { email, name, consent } = await jsonBody(request);
        // Only add someone who agreed: the form must say so, and the statement says how.
        if (!isEmail(email) || consent !== true || (name !== undefined && !isLine(name, 100)))
          return invalid(["email", "name", "consent"]);
        try {
          const { created, contact } = await prawnwire.contacts.upsert({
            email,
            name,
            consentStatement: "Ticked the newsletter box on the sign-up form",
            tags: ["newsletter"],
          });
          return Response.json({ id: contact.id, status: contact.status }, { status: created ? 201 : 200 });
        } catch (error) {
          return failed("add contact", error);
        }
      },
      GET: async (request) => {
        const email = new URL(request.url).searchParams.get("email");
        if (!isEmail(email)) return invalid(["email"]);
        try {
          const { contacts } = await prawnwire.contacts.list({ email });
          return Response.json({ contacts: contacts.map(({ id, status, tags }) => ({ id, status, tags })) });
        } catch (error) {
          return failed("find contact", error);
        }
      },
    },

    "/webhooks/prawnwire": {
      POST: async (request) => {
        // text() gives the body exactly as it arrived: the signature covers those bytes.
        const rawBody = await request.text();
        const status = await handleInbound(
          prawnwire,
          rawBody,
          request.headers.get("prawnwire-signature") ?? undefined,
          webhookSecret,
        );
        return new Response(null, { status });
      },
    },
  },

  fetch: () => Response.json({ error: "not_found" }, { status: 404 }),

  // Anything that slips through gets a fixed answer, never the error text.
  error: () => {
    console.error("unhandled error");
    return Response.json({ error: "internal_error" }, { status: 500 });
  },
});

console.log(`Listening on http://localhost:${server.port}`);
