import { render } from "@react-email/render";
import { from, prawnwire } from "@/lib/config";
import { Welcome } from "@/emails/welcome";
import { failed, invalid, jsonBody } from "@/lib/http";
import { isEmail, isLine } from "@/lib/validate";

export async function POST(request) {
  const { to, name } = await jsonBody(request);
  if (!isEmail(to) || !isLine(name, 100)) return invalid(["to", "name"]);

  // React Email renders the template to HTML on your server. Prawnwire only receives the finished message.
  const html = await render(<Welcome name={name} />);
  const text = await render(<Welcome name={name} />, { plainText: true });

  try {
    const sent = await prawnwire().emails.send({
      from: from(),
      to,
      subject: "Welcome aboard",
      html,
      text,
      tag: "nextjs-welcome",
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed("send welcome", error);
  }
}
