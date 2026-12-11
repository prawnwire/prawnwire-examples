import { createClient, exitWith, from, required } from "../src/lib/config.js";
import { createToken, ttlSeconds } from "../src/lib/token.js";
import { escapeHtml, isEmail } from "../src/lib/validate.js";

// Step 1 of double opt-in: email a confirmation link. Nobody is added to the list yet.
//   npx tsx examples/double-optin-subscribe.ts grace@example.org "Grace Example"
const [email, name = null] = process.argv.slice(2);
if (!isEmail(email)) {
  console.error('Usage: double-optin-subscribe.ts <email> ["Name"]');
  process.exit(1);
}

const prawnwire = createClient();

// The token carries the address and its expiry, signed with a secret only this app knows.
// Nothing is stored: confirming means checking the signature.
const token = createToken(email, name, required("DOUBLE_OPTIN_SECRET"), ttlSeconds());
const link = `${required("APP_URL")}/double-optin/confirm?token=${encodeURIComponent(token)}`;

try {
  const sent = await prawnwire.emails.send({
    from: from(),
    to: email,
    subject: "Confirm your subscription",
    html: `<p>Hi ${escapeHtml(name ?? "there")},</p><p><a href="${link}">Confirm your subscription</a></p><p>The link works for ${Math.round(ttlSeconds() / 60)} minutes.</p>`,
    text: `Confirm your subscription: ${link}`,
    tag: "double-optin",
  });
  console.log("Confirmation sent:", sent.messageId);
} catch (error) {
  exitWith(error);
}
