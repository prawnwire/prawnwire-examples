// A small local stand-in for the Prawnwire API, used only by test.sh. It makes no network calls.
//
//   import { startMock, signWebhook } from "./mock-prawnwire.mjs";
//   const mock = await startMock();           // listens on 127.0.0.1, a free port
//   mock.baseUrl                              // http://127.0.0.1:PORT/v1
//   mock.requests                             // every request the API received, in order
//   mock.addMailbox(address)                  // create an agent mailbox
//   mock.deliver(address, { from, subject, text })   // put a message in an agent mailbox
//   await mock.close();
//
// Run as a program (`node mock-prawnwire.mjs`) it prints `MOCK_URL=<baseUrl>` once it is ready and
// serves a few control routes under /__mock/ (requests, deliver, reset) for tests in other languages.
import crypto from "node:crypto";
import http from "node:http";
import { pathToFileURL } from "node:url";

export const MOCK_API_KEY = "pw_test_mock_key";

/** The Prawnwire-Signature header for a body: `t=<unix seconds>,v1=<hex HMAC SHA-256 of "<t>.<body>">`. */
export function signWebhook(secret, body, t = Math.floor(Date.now() / 1000)) {
  const v1 = crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

const b64url = (text) => Buffer.from(text).toString("base64url");
const refuse = (address) => /^refused@/i.test(address.trim().replace(/^.*<|>$/g, ""));
const addressesOf = (field) =>
  String(field ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
const plainAddress = (text) => (text.match(/<([^>]+)>/)?.[1] ?? text).trim();

function linksOf(text, html) {
  const urls = new Set();
  for (const match of (html ?? "").matchAll(/href="([^"]+)"/g)) urls.add(match[1].replaceAll("&amp;", "&"));
  for (const match of (text ?? "").matchAll(/https?:\/\/[^\s"'<>]+/g)) urls.add(match[0]);
  return [...urls].map((url) => ({ url, text: url }));
}

function stripTags(html) {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function startMock({ apiKey = MOCK_API_KEY, host = "127.0.0.1", port = 0 } = {}) {
  const requests = [];
  const mailboxes = new Map(); // address -> { info, messages: [] }
  const contacts = new Map(); // email -> contact
  let counter = 0;

  const domains = [
    { domain: "example.com", status: "verified", verified_at: "2026-11-01T10:00:00.000Z", created_at: "2026-10-30T09:00:00.000Z" },
    { domain: "mail.example.org", status: "pending", verified_at: null, created_at: "2026-12-01T09:00:00.000Z" },
  ];

  function deliver(address, { from, subject = "", text = "", html = null, headers = {} }) {
    const box = mailboxes.get(address.toLowerCase());
    if (!box) return null;
    const n = ++counter;
    const body = text || (html ? stripTags(html) : "");
    const sender = plainAddress(from);
    const message = {
      id: b64url(`inbox:${1765498000 + n}:${n}`),
      thread_id: b64url(`thread-${n}`),
      folder: "inbox",
      from: [{ name: null, address: sender }],
      to: [{ name: null, address: box.info.address }],
      subject,
      date: new Date().toISOString(),
      received_at: new Date().toISOString(),
      snippet: body.slice(0, 120),
      labels: [],
      cc: [],
      text: body,
      html,
      links: linksOf(text, html),
      attachments: [],
      headers,
    };
    box.messages.push(message);
    return message;
  }

  /** One message of POST /email, or one entry of a batch. Returns [httpStatus, body]. */
  function acceptEmail(message) {
    if (typeof message !== "object" || message === null) return [422, { ErrorCode: 300, Message: "Invalid message." }];
    const to = addressesOf(message.To);
    if (!message.From || to.length === 0) return [422, { ErrorCode: 300, Message: "Zero recipients specified." }];
    if (!message.TextBody && !message.HtmlBody) return [422, { ErrorCode: 300, Message: "Provide either email TextBody or HtmlBody or both." }];
    if (to.some((address) => !plainAddress(address).includes("@"))) return [422, { ErrorCode: 300, Message: "Invalid email request. Invalid 'To' address." }];
    if (to.some(refuse)) return [422, { ErrorCode: 406, Message: "You tried to send to recipients that have all been marked as inactive." }];
    for (const recipient of to) {
      deliver(plainAddress(recipient), { from: message.From, subject: message.Subject, text: message.TextBody, html: message.HtmlBody });
    }
    const n = ++counter;
    return [
      200,
      { To: message.To, SubmittedAt: new Date().toISOString(), MessageID: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ErrorCode: 0, Message: "OK" },
    ];
  }

  const emailError = (status, code, message) => [status, { ErrorCode: code, Message: message }];
  const agentError = (status, code, message) => [status, { error: { code, message } }];

  /** One message of POST /email/withTemplate, or one entry of its batch. Returns [httpStatus, body]. */
  function acceptTemplateEmail(message) {
    if (typeof message !== "object" || message === null) return [422, { ErrorCode: 300, Message: "Invalid message." }];
    const to = addressesOf(message.To);
    if (!message.From || to.length === 0) return [422, { ErrorCode: 300, Message: "Zero recipients specified." }];
    if (message.TemplateId === undefined && !message.TemplateAlias) return [422, { ErrorCode: 300, Message: "Provide TemplateId or TemplateAlias." }];
    const model = message.TemplateModel;
    if (typeof model !== "object" || model === null) return [422, { ErrorCode: 300, Message: "TemplateModel is required." }];
    if (!("receipt_id" in model)) return [422, { ErrorCode: 1120, Message: "The template needs a value for receipt_id." }];
    const n = ++counter;
    return [200, { To: message.To, SubmittedAt: new Date().toISOString(), MessageID: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ErrorCode: 0, Message: "OK" }];
  }

  function route(method, segments, query, json) {
    const [head, second, third, fourth] = segments;
    if (method === "POST" && head === "email" && !second) return acceptEmail(json);
    if (method === "POST" && head === "email" && second === "batch") {
      if (!Array.isArray(json)) return emailError(422, 300, "The body must be a list of messages.");
      if (json.length > 500) return [413, { code: "PAYLOAD_TOO_LARGE", message: "Too many messages." }];
      return [200, json.map((item) => acceptEmail(item)[1])];
    }
    if (method === "POST" && head === "email" && second === "withTemplate") return acceptTemplateEmail(json);
    if (method === "POST" && head === "email" && second === "batchWithTemplates") {
      if (!Array.isArray(json?.Messages)) return [422, { ErrorCode: 300, Message: "The body must hold Messages." }];
      return [200, json.Messages.map((item) => acceptTemplateEmail(item)[1])];
    }
    if (method === "POST" && head === "events" && !second) {
      if (!json?.name || (!json.email && !json.user_id)) return [422, { ErrorCode: 300, Message: "name and an email or a user_id are required." }];
      return [201, { data: { id: `evt_${++counter}`, name: json.name, contact_id: crypto.randomUUID(), created_contact: false, occurred_at: new Date().toISOString() } }];
    }
    if (method === "GET" && head === "domains") return [200, { data: domains }];

    if (head === "contacts" && !second) {
      if (method === "POST") {
        const email = String(json?.email ?? "").toLowerCase();
        if (!email) return emailError(422, 300, "email: required");
        const found = contacts.get(email);
        if (found && found.status !== "subscribed") return emailError(422, 1241, "The contact is not subscribed.");
        if (!found && !json.consent_statement) return emailError(422, 300, "consent_statement: required for a new contact");
        const now = new Date().toISOString();
        const contact = found ?? {
          id: crypto.randomUUID(),
          email,
          name: null,
          status: "subscribed",
          tags: [],
          fields: {},
          lists: [],
          consent: { source: "api", statement: json.consent_statement, at: now },
          created_at: now,
          status_changed_at: now,
        };
        if (json.name !== undefined) contact.name = json.name;
        contact.tags = [...new Set([...contact.tags, ...(json.tags ?? [])])];
        contact.lists = [...new Set([...contact.lists, ...(json.lists ?? [])])];
        contacts.set(email, contact);
        return [found ? 200 : 201, { created: !found, data: contact }];
      }
      if (method === "GET") {
        if ("email" in query) {
          const found = contacts.get(String(query.email).toLowerCase());
          return [200, { data: found ? [found] : [] }];
        }
        return [200, { data: [...contacts.values()], total: contacts.size }];
      }
    }

    if (head === "agent-mailboxes") {
      if (!second) {
        if (method === "POST") {
          const address = `${json?.local_part}@${json?.domain}`.toLowerCase();
          if (!json?.local_part || !json?.domain || !json?.name || !json?.kind) return agentError(422, "invalid_request", "local_part, domain, name and kind are required.");
          if (mailboxes.has(address)) return agentError(409, "conflict", "That address is taken.");
          const now = Date.now();
          const info = {
            address,
            name: json.name,
            kind: json.kind,
            status: "ready",
            paused: false,
            expires_at: json.kind === "throwaway" ? new Date(now + (json.expires_in ?? 86400) * 1000).toISOString() : null,
            created_at: new Date(now).toISOString(),
          };
          mailboxes.set(address, { info, messages: [] });
          return [201, info];
        }
        if (method === "GET") return [200, { data: [...mailboxes.values()].map((box) => box.info), next_cursor: null }];
      } else {
        const box = mailboxes.get(second.toLowerCase());
        if (!box) return agentError(404, "not_found", "No such mailbox.");
        if (!third) {
          if (method === "GET") return [200, box.info];
          if (method === "DELETE") {
            mailboxes.delete(second.toLowerCase());
            return [200, { ...box.info, status: "deleting" }];
          }
        }
        if (third === "messages" && !fourth) {
          if (method === "GET") {
            const since = query.since ? Date.parse(query.since) : 0;
            const data = box.messages
              .filter((m) => Date.parse(m.received_at) >= since)
              .filter((m) => !query.subject || m.subject.includes(query.subject))
              .filter((m) => !query.from || m.from.some((a) => a.address.includes(query.from)))
              .map(({ cc, text, html, links, attachments, headers, ...summary }) => summary)
              .reverse();
            return [200, { data, next_cursor: null }];
          }
          if (method === "POST") {
            const original = json?.reply_to ? box.messages.find((m) => m.id === json.reply_to) : undefined;
            if (json?.reply_to && !original) return agentError(404, "not_found", "No message with that reply_to.");
            if (!original && (!json?.to || !json?.subject)) return agentError(422, "invalid_request", "A new message needs to and subject.");
            if (!json?.text && !json?.html) return agentError(422, "invalid_request", "A message needs text or html.");
            const n = ++counter;
            const to = original ? original.from.map((a) => a.address) : [].concat(json.to).map((r) => (typeof r === "string" ? r : r.address));
            const messageId = `<mock-${n}@${box.info.address.split("@")[1]}>`;
            box.sent ??= [];
            box.sent.push({ ...json, message_id: messageId, to });
            return [202, { message_id: messageId, thread_key: original ? original.thread_id : messageId, to }];
          }
        }
        if (third === "messages" && fourth && method === "GET") {
          const found = box.messages.find((m) => m.id === fourth);
          if (!found) return agentError(404, "not_found", "No such message.");
          const { headers, ...message } = found;
          return [200, message];
        }
      }
    }
    return agentError(404, "not_found", `No route for ${method} /${segments.join("/")}.`);
  }

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const url = new URL(req.url, "http://mock");
    const send = (status, body) => {
      const text = JSON.stringify(body);
      res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(text) });
      res.end(text);
    };

    if (url.pathname.startsWith("/__mock/")) {
      const action = url.pathname.slice("/__mock/".length);
      if (action === "requests") return send(200, requests);
      if (action === "reset") {
        requests.length = 0;
        return send(200, { ok: true });
      }
      if (action === "deliver") {
        const input = JSON.parse(raw);
        return send(200, deliver(input.address, input) ?? { error: "no such mailbox" });
      }
      return send(404, { error: "unknown control route" });
    }

    let json;
    try {
      json = raw ? JSON.parse(raw) : undefined;
    } catch {
      json = undefined;
    }
    const query = Object.fromEntries(url.searchParams);
    const record = {
      method: req.method,
      path: url.pathname.replace(/^\/v1/, ""),
      query,
      headers: req.headers,
      raw,
      json,
    };
    requests.push(record);

    if (req.headers.authorization !== `Bearer ${apiKey}`) {
      return send(401, record.path.startsWith("/email") ? { ErrorCode: 10, Message: "No Account or Server API tokens were supplied in the HTTP headers." } : { error: { code: "unauthorized", message: "Invalid API key." } });
    }
    const segments = record.path.split("/").filter(Boolean).map(decodeURIComponent);
    const [status, body] = route(req.method, segments, query, json);
    record.status = status;
    send(status, body);
  });

  await new Promise((resolve) => server.listen(port, host, resolve));
  const address = server.address();
  return {
    host,
    port: address.port,
    baseUrl: `http://${host}:${address.port}/v1`,
    apiKey,
    requests,
    mailboxes,
    contacts,
    deliver,
    addMailbox(address) {
      const info = { address, name: address, kind: "kept", status: "ready", paused: false, expires_at: null, created_at: new Date().toISOString() };
      mailboxes.set(address.toLowerCase(), { info, messages: [] });
    },
    /** The requests after the first `from`, so a test can look at just what one step sent. */
    since: (from) => requests.slice(from),
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const mock = await startMock({ host: process.env.MOCK_HOST ?? "127.0.0.1", port: Number(process.env.MOCK_PORT ?? 0) });
  console.log(`MOCK_URL=${mock.baseUrl}`);
  console.log(`MOCK_API_KEY=${mock.apiKey}`);
  const stop = () => mock.close().then(() => process.exit(0));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
