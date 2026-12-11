import { from, prawnwire } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { isEmail } from "@/lib/validate";

// A 1x1 PNG. Use your own logo in real mail.
const logo = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

export async function POST(request: Request) {
  const { to } = await jsonBody(request);
  if (!isEmail(to)) return invalid(["to"]);

  try {
    const sent = await prawnwire().emails.send({
      from: from(),
      to,
      subject: "An inline image",
      // The HTML points at the attachment with cid:<contentId>.
      html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
      text: "Our logo is shown in the HTML version of this message.",
      attachments: [{ filename: "logo.png", content: logo, contentType: "image/png", contentId: "logo" }],
      tag: "nextjs-cid",
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed("send cid", error);
  }
}
