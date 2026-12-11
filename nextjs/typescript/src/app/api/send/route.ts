import { from, prawnwire } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { escapeHtml, isEmail, isLine, isText } from "@/lib/validate";

export async function POST(request: Request) {
  const { to, subject, message } = await jsonBody(request);
  const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await prawnwire().emails.send({
      from: from(),
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: "nextjs-send",
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed("send", error);
  }
}
