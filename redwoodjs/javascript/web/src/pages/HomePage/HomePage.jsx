import { Metadata } from '@redwoodjs/web'

const examples = [
  {
    "title": "Basic send",
    "method": "POST",
    "route": "/.redwood/functions/send",
    "what": "Sends one message from your verified domain. The message is escaped in the HTML body.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/send -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\",\"subject\":\"Hello\",\"message\":\"Hi Grace\"}'"
  },
  {
    "title": "Batch send",
    "method": "POST",
    "route": "/.redwood/functions/sendBatch",
    "what": "Sends up to 50 messages in one request and reports which were sent and which the API refused.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/sendBatch -H 'content-type: application/json' -d '{\"recipients\":[\"a@example.com\",\"b@example.com\"]}'"
  },
  {
    "title": "Send with a template",
    "method": "POST",
    "route": "/.redwood/functions/sendTemplate",
    "what": "Sends the receipt template with a name and a receipt number filled in.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/sendTemplate -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\",\"name\":\"Grace\",\"receiptId\":\"R-1042\"}'"
  },
  {
    "title": "Events",
    "method": "POST",
    "route": "/.redwood/functions/events",
    "what": "Records a plan_upgraded event for a contact.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/events -H 'content-type: application/json' -d '{\"email\":\"fan@example.org\",\"plan\":\"pro\"}'"
  },
  {
    "title": "Attachments",
    "method": "POST",
    "route": "/.redwood/functions/sendAttachment",
    "what": "Sends a message with a CSV file attached.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/sendAttachment -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\"}'"
  },
  {
    "title": "Inline (cid) attachments",
    "method": "POST",
    "route": "/.redwood/functions/sendCid",
    "what": "Sends an HTML message that shows an attached image inline with cid:logo.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/sendCid -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\"}'"
  },
  {
    "title": "Domains",
    "method": "GET",
    "route": "/.redwood/functions/domains",
    "what": "Lists the domains of your organization and whether each is verified.",
    "curl": "curl http://localhost:8910/.redwood/functions/domains"
  },
  {
    "title": "Prevent threading",
    "method": "POST",
    "route": "/.redwood/functions/sendUnthreaded",
    "what": "Adds a new X-Entity-Ref-ID header to every message so Gmail does not group messages with the same subject.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/sendUnthreaded -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\",\"subject\":\"Your daily update\",\"message\":\"Nothing new today.\"}'"
  },
  {
    "title": "Double opt-in",
    "method": "POST",
    "route": "/.redwood/functions/doubleOptinSubscribe",
    "what": "Emails a confirmation link with a signed, expiring token. The link opens /double-optin/confirm, which shows a button; pressing it adds the contact with a consent statement.",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/doubleOptinSubscribe -H 'content-type: application/json' -d '{\"email\":\"ada@example.com\",\"name\":\"Ada\"}'"
  },
  {
    "title": "Inbound (agent mailbox)",
    "method": "POST",
    "route": "/.redwood/functions/webhook",
    "what": "Receives the agent.message.received webhook, verifies the signature on the raw body, reads the message by id and replies in thread. Prawnwire calls it; you do not.",
    "curl": null
  },
  {
    "title": "Newsletter contacts",
    "method": "POST",
    "route": "/.redwood/functions/contacts",
    "what": "Adds a contact with a consent statement (POST), or looks one up by email (GET /api/contacts?email=...).",
    "curl": "curl -X POST http://localhost:8910/.redwood/functions/contacts -H 'content-type: application/json' -d '{\"email\":\"grace@example.com\",\"name\":\"Grace\",\"consent\":true}'"
  }
]

const HomePage = () => {
  return (
    <>
      <Metadata title="Prawnwire examples for RedwoodJS" />
      <h1>Prawnwire examples for RedwoodJS</h1>
      <p>Each example is a function on the API side. The API key never leaves the server.</p>
      <ul>
        {examples.map((example) => (
          <li key={example.route}>
            <h2>{example.title}</h2>
            <p>{example.what}</p>
            <p>
              {example.method}{' '}
              {example.method === 'GET' ? (
                <a href={example.route}>
                  <code>{example.route}</code>
                </a>
              ) : (
                <code>{example.route}</code>
              )}
            </p>
            {example.curl && (
              <pre>
                <code>{example.curl}</code>
              </pre>
            )}
          </li>
        ))}
      </ul>
      <p>
        The confirmation link for the double opt-in example opens <code>/.redwood/functions/doubleOptinConfirm</code>.
      </p>
    </>
  )
}

export default HomePage
