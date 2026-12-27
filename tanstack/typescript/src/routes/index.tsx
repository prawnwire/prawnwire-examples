import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'

const examples = [
  {
    "title": "Basic send",
    "method": "POST",
    "route": "/api/send",
    "what": "Sends one message from your verified domain. The message is escaped in the HTML body.",
    "curl": "curl -X POST ORIGIN/api/send -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\",\"subject\":\"Hello\",\"message\":\"Hi Grace\"}'"
  },
  {
    "title": "Batch send",
    "method": "POST",
    "route": "/api/send-batch",
    "what": "Sends up to 50 messages in one request and reports which were sent and which the API refused.",
    "curl": "curl -X POST ORIGIN/api/send-batch -H 'content-type: application/json' -d '{\"recipients\":[\"a@example.com\",\"b@example.com\"]}'"
  },
  {
    "title": "Send with a template",
    "method": "POST",
    "route": "/api/send-template",
    "what": "Sends the receipt template with a name and a receipt number filled in.",
    "curl": "curl -X POST ORIGIN/api/send-template -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\",\"name\":\"Grace\",\"receiptId\":\"R-1042\"}'"
  },
  {
    "title": "Events",
    "method": "POST",
    "route": "/api/events",
    "what": "Records a plan_upgraded event for a contact.",
    "curl": "curl -X POST ORIGIN/api/events -H 'content-type: application/json' -d '{\"email\":\"fan@example.org\",\"plan\":\"pro\"}'"
  },
  {
    "title": "Attachments",
    "method": "POST",
    "route": "/api/send-attachment",
    "what": "Sends a message with a CSV file attached.",
    "curl": "curl -X POST ORIGIN/api/send-attachment -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\"}'"
  },
  {
    "title": "Inline (cid) attachments",
    "method": "POST",
    "route": "/api/send-cid",
    "what": "Sends an HTML message that shows an attached image inline with cid:logo.",
    "curl": "curl -X POST ORIGIN/api/send-cid -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\"}'"
  },
  {
    "title": "Domains",
    "method": "GET",
    "route": "/api/domains",
    "what": "Lists the domains of your organization and whether each is verified.",
    "curl": "curl ORIGIN/api/domains"
  },
  {
    "title": "Prevent threading",
    "method": "POST",
    "route": "/api/send-unthreaded",
    "what": "Adds a new X-Entity-Ref-ID header to every message so Gmail does not group messages with the same subject.",
    "curl": "curl -X POST ORIGIN/api/send-unthreaded -H 'content-type: application/json' -d '{\"to\":\"grace@example.com\",\"subject\":\"Your daily update\",\"message\":\"Nothing new today.\"}'"
  },
  {
    "title": "Double opt-in",
    "method": "POST",
    "route": "/api/double-optin/subscribe",
    "what": "Emails a confirmation link with a signed, expiring token. The link opens /double-optin/confirm, which shows a button; pressing it adds the contact with a consent statement.",
    "curl": "curl -X POST ORIGIN/api/double-optin/subscribe -H 'content-type: application/json' -d '{\"email\":\"ada@example.com\",\"name\":\"Ada\"}'"
  },
  {
    "title": "Inbound (agent mailbox)",
    "method": "POST",
    "route": "/api/webhook",
    "what": "Receives the agent.message.received webhook, verifies the signature on the raw body, reads the message by id and replies in thread. Prawnwire calls it; you do not.",
    "curl": null
  },
  {
    "title": "Newsletter contacts",
    "method": "POST",
    "route": "/api/contacts",
    "what": "Adds a contact with a consent statement (POST), or looks one up by email (GET /api/contacts?email=...).",
    "curl": "curl -X POST ORIGIN/api/contacts -H 'content-type: application/json' -d '{\"email\":\"grace@example.com\",\"name\":\"Grace\",\"consent\":true}'"
  }
]

// The address the page is served from, so the curl commands can be copied as they are.
const getOrigin = createServerFn({ method: 'GET' }).handler(() => new URL(getRequest().url).origin)

export const Route = createFileRoute('/')({
  loader: () => getOrigin(),
  component: Home,
})

function Home() {
  const origin = Route.useLoaderData()
  return (
    <>
      <h1>Prawnwire examples for TanStack Start</h1>
      <p>Each example is a server route. The API key never leaves the server.</p>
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
                <code>{example.curl.replace('ORIGIN', origin)}</code>
              </pre>
            )}
          </li>
        ))}
      </ul>
      <p>
        The confirmation link for the double opt-in example opens <code>/double-optin/confirm</code>.
      </p>
    </>
  )
}
