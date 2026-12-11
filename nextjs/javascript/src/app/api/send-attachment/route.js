import { from, prawnwire } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { isEmail } from "@/lib/validate";

export async function POST(request) {
  const { to } = await jsonBody(request);
  if (!isEmail(to)) return invalid(["to"]);

  try {
    const sent = await prawnwire().emails.send({
      from: from(),
      to,
      subject: "Your report",
      text: "The report is attached.",
      // Bytes are encoded to base64 for you. A string is sent as it is, so pass base64 text if you encode yourself.
      attachments: [
        { filename: "report.csv", content: Buffer.from("name,plan\nGrace Example,pro\n"), contentType: "text/csv" },
      ],
      tag: "nextjs-attachment",
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed("send attachment", error);
  }
}
