const routes = [
  ["POST /api/send", "one message"],
  ["POST /api/send-batch", "a batch, with a result for each message"],
  ["POST /api/send-template", "a message with a template and its values"],
  ["POST /api/events", "an event for a contact"],
  ["POST /api/send-attachment", "a message with a file attached"],
  ["POST /api/send-cid", "a message with an inline image"],
  ["POST /api/send-unthreaded", "a message Gmail will not group"],
  ["POST /api/send-welcome", "a React Email template rendered to HTML"],
  ["GET /api/domains", "the organization's domains"],
  ["POST /api/double-optin/subscribe", "email a signed confirmation link"],
  ["POST /api/webhooks/prawnwire", "the agent.message.received webhook"],
  ["POST /api/contacts", "add a newsletter contact"],
];

export default function Home() {
  return (
    <main>
      <h1>Prawnwire and Next.js</h1>
      <p>
        Each route below is a route handler in <code>src/app/api</code>. See the README for curl commands.
      </p>
      <ul>
        {routes.map(([route, what]) => (
          <li key={route}>
            <code>{route}</code>: {what}
          </li>
        ))}
      </ul>
    </main>
  );
}
