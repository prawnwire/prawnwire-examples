import { createClient, exitWith, required } from "../src/lib/config.js";
import { readToken } from "../src/lib/token.js";

// Step 2 of double opt-in: the token from the link proves the person owns the address.
//   npx tsx examples/double-optin-confirm.ts <token>
const payload = readToken(process.argv[2], required("DOUBLE_OPTIN_SECRET"));
if (!payload) {
  console.error("That link is not valid or has expired. Ask for a new one.");
  process.exit(1);
}

const prawnwire = createClient();

try {
  // A new contact needs a consent statement: where and how the person agreed. It is stored with the contact.
  const { created, contact } = await prawnwire.contacts.upsert({
    email: payload.email,
    name: payload.name ?? undefined, // null would clear a name the contact already has
    consentStatement: `Confirmed by email link on ${new Date().toISOString()}`,
    tags: ["double-opt-in"],
  });
  console.log(created ? "Subscribed" : "Already subscribed", contact.email, `(${contact.status})`);
} catch (error) {
  exitWith(error);
}
