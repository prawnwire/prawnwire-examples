import { createServer } from "node:http";
import { createClient, required } from "../src/lib/config.js";
import { handleInbound } from "../src/lib/inbound.js";

// An agent mailbox receives mail, Prawnwire posts agent.message.received to this server, and the
// server answers in the same thread. Create the endpoint with prawnwire.agentWebhooks.create (the signing
// secret is shown once) and set PRAWNWIRE_WEBHOOK_SECRET to it.
const prawnwire = createClient();
const secret = required("PRAWNWIRE_WEBHOOK_SECRET");
const port = Number(process.env.PORT || 3001);

const server = createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/webhooks/prawnwire") {
    response.writeHead(404).end();
    return;
  }
  // Collect the raw body: the signature covers exactly these bytes.
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 1_000_000) {
      response.writeHead(413).end();
      return;
    }
    chunks.push(chunk);
  }
  const rawBody = Buffer.concat(chunks).toString("utf8");
  const header = request.headers["prawnwire-signature"];
  const status = await handleInbound(prawnwire, rawBody, Array.isArray(header) ? header[0] : header, secret);
  response.writeHead(status).end();
});

server.listen(port, () => console.log(`Listening on http://localhost:${port}/webhooks/prawnwire`));
