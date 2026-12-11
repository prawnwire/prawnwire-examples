import { createClient, defaultTo, exitWith, from } from "../src/lib/config.js";

const prawnwire = createClient();

// A 1x1 PNG, base64 encoded. Use your own logo in real mail.
const logo =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

try {
  const sent = await prawnwire.emails.send({
    from: from(),
    to: defaultTo(),
    subject: "An inline image",
    // The HTML points at the attachment with cid:<contentId>.
    html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
    text: "Our logo is shown in the HTML version of this message.",
    attachments: [{ filename: "logo.png", content: logo, contentType: "image/png", contentId: "logo" }],
    tag: "with-cid-attachments",
  });
  console.log("Queued message", sent.messageId);
} catch (error) {
  exitWith(error);
}
