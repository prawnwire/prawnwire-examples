import { createClient, defaultTo, exitWith, from } from "../src/lib/config.js";

const prawnwire = createClient();

// Recipients come from the command line. The default list ends with an address that is not valid, to show
// what a refusal inside a batch looks like.
const recipients = process.argv.length > 2 ? process.argv.slice(2) : [defaultTo(), "not-an-address"];

try {
  // One request for up to 500 messages. The call itself only fails when the whole request does
  // (bad key, rate limit, network). A message the API refuses comes back as { ok: false }.
  const results = await prawnwire.emails.sendBatch(
    recipients.map((to) => ({
      from: from(),
      to,
      subject: "Your weekly summary",
      text: "Here is what happened this week.",
      tag: "batch-send",
    })),
  );

  results.forEach((result, index) => {
    const to = recipients[index];
    if (result.ok) console.log(`sent     ${to} ${result.messageId}`);
    else console.log(`refused  ${to} code ${result.errorCode}: ${result.message}`);
  });

  const refused = results.filter((result) => !result.ok).length;
  console.log(`${results.length - refused} sent, ${refused} refused`);
} catch (error) {
  exitWith(error);
}
