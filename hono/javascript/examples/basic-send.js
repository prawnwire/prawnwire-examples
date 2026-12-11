import { createClient, defaultTo, exitWith, from } from "../src/lib/config.js";

const prawnwire = createClient();

try {
  const sent = await prawnwire.emails.send({
    from: from(),
    to: defaultTo(),
    subject: "Hello from Prawnwire",
    html: "<p>It works. This message was sent with the <strong>Prawnwire</strong> Node SDK.</p>",
    // A plain text part next to the HTML helps spam filters and text-only clients.
    text: "It works. This message was sent with the Prawnwire Node SDK.",
    tag: "basic-send",
  });
  console.log("Queued message", sent.messageId, "at", sent.submittedAt);
} catch (error) {
  exitWith(error);
}
