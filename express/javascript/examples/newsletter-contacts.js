import { createClient, defaultTo, exitWith } from "../src/lib/config.js";

const prawnwire = createClient();
const email = process.argv[2] ?? defaultTo();

try {
  // Needs Newsletters turned on for the organization and a key with contacts:write.
  // A new contact needs a consent statement. Someone who unsubscribed, bounced or complained is never
  // resubscribed: the API refuses with code 1241 and changes nothing.
  const { created, contact } = await prawnwire.contacts.upsert({
    email,
    name: "Grace Example",
    tags: ["customer"],
    consentStatement: "Ticked the newsletter box at checkout",
  });
  console.log(created ? "Created" : "Updated", contact.id, contact.status);

  // Look one contact up by email (needs contacts:read).
  const { contacts } = await prawnwire.contacts.list({ email });
  console.log("Found", contacts.length, "contact(s). Tags:", contacts[0]?.tags.join(", "));
} catch (error) {
  exitWith(error);
}
