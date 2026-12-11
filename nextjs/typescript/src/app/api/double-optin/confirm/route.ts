import { prawnwire, required } from "@/lib/config";
import { failed, html } from "@/lib/http";
import { readToken } from "@/lib/token";

// The form on /double-optin/confirm posts here. The page only shows a button: a mail scanner that
// prefetches the link in the email would otherwise subscribe people who never clicked.
export async function POST(request: Request) {
  const form = await request.formData().catch(() => new FormData());
  const payload = readToken(form.get("token"), required("DOUBLE_OPTIN_SECRET"));
  if (!payload) return html("<p>This link is not valid or has expired. Please subscribe again.</p>", 400);

  try {
    await prawnwire().contacts.upsert({
      email: payload.email,
      name: payload.name ?? undefined, // null would clear a name the contact already has
      // The consent statement records how this person agreed. It is kept with the contact.
      consentStatement: `Confirmed by email link on ${new Date().toISOString()}`,
      tags: ["double-opt-in"],
    });
    return html("<p>You are subscribed. Thank you.</p>");
  } catch (error) {
    return failed("subscribe", error);
  }
}
