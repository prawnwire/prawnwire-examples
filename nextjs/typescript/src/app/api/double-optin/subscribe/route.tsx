import { render } from "@react-email/render";
import { ConfirmSubscription } from "@/emails/confirm-subscription";
import { from, prawnwire, required } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { createToken, ttlSeconds } from "@/lib/token";
import { isEmail, isLine } from "@/lib/validate";

export async function POST(request: Request) {
  const { email, name } = await jsonBody(request);
  if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(["email", "name"]);

  // The token carries the address and its expiry, signed with a secret only this app knows.
  // Nothing is stored: confirming means checking the signature.
  const token = createToken(email, name ?? null, required("DOUBLE_OPTIN_SECRET"), ttlSeconds());
  const link = `${required("APP_URL")}/double-optin/confirm?token=${encodeURIComponent(token)}`;
  const html = await render(<ConfirmSubscription name={name ?? "there"} link={link} />);

  try {
    await prawnwire().emails.send({
      from: from(),
      to: email,
      subject: "Confirm your subscription",
      html,
      text: `Confirm your subscription: ${link}`,
      tag: "nextjs-double-optin",
    });
    // The same answer whether or not the address is already subscribed: the form leaks nothing.
    return Response.json({ status: "confirmation_sent" }, { status: 202 });
  } catch (error) {
    return failed("send confirmation", error);
  }
}
