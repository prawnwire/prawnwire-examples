import { randomUUID } from "node:crypto";
import { from, prawnwire } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { isEmail, isLine, isText } from "@/lib/validate";

export async function POST(request: Request) {
  const { to, subject, message } = await jsonBody(request);
  const bad = [!isEmail(to) && "to", !isLine(subject) && "subject", !isText(message) && "message"].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await prawnwire().emails.send({
      from: from(),
      to,
      subject,
      text: message,
      // A value that is new for every message keeps Gmail from grouping messages with the same subject.
      headers: { "X-Entity-Ref-ID": randomUUID() },
      tag: "nextjs-unthreaded",
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed("send unthreaded", error);
  }
}
