import { from, prawnwire } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { isEmail, isLine } from "@/lib/validate";

export async function POST(request: Request) {
  const { to, name, receiptId } = await jsonBody(request);
  const bad = [!isEmail(to) && "to", !isLine(name, 100) && "name", !isLine(receiptId, 40) && "receiptId"].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await prawnwire().emails.sendWithTemplate({
      from: from(),
      to,
      templateAlias: "receipt",
      templateModel: { name, receipt_id: receiptId },
      tag: "nextjs-send-template",
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed("send template", error);
  }
}
