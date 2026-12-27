import { createClient, defaultTo, exitWith, from } from "../src/lib/config.js";

const prawnwire = createClient();

try {
  // Run once with --create to make the template. Its alias is "receipt".
  if (process.argv.includes("--create")) {
    await prawnwire.templates.create({
      name: "Receipt",
      alias: "receipt",
      subject: "Receipt {{receipt_id}}",
      htmlBody: "<p>Hi {{name}}, thanks for your order {{receipt_id}}.</p>",
      textBody: "Hi {{name}}, thanks for your order {{receipt_id}}.",
    });
    console.log("Created the receipt template");
  }

  // The keys of templateModel are yours and are never renamed. A value the template writes outside any section
  // is required: leave receipt_id out and the API refuses with code 1120.
  const sent = await prawnwire.emails.sendWithTemplate({
    from: from(),
    to: defaultTo(),
    templateAlias: "receipt",
    templateModel: { name: "Grace", receipt_id: "R-1042", items: [{ title: "Seat", price: "$5" }] },
    tag: "with-template",
  });
  console.log("Queued message", sent.messageId, "at", sent.submittedAt);
} catch (error) {
  exitWith(error);
}
