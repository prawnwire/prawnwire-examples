import { from, prawnwire } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { isEmail } from "@/lib/validate";

export async function POST(request: Request) {
  const { recipients } = await jsonBody(request);
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 50 || !recipients.every(isEmail)) {
    return invalid(["recipients"]);
  }

  try {
    const results = await prawnwire().emails.sendBatch(
      recipients.map((to: string) => ({
        from: from(),
        to,
        subject: "Your weekly summary",
        text: "Here is what happened this week.",
        tag: "nextjs-batch",
      })),
    );
    // The batch call succeeds even when some messages are refused: report each one.
    return Response.json({
      results: results.map((result, index) =>
        result.ok
          ? { to: recipients[index], status: "sent", id: result.messageId }
          : { to: recipients[index], status: "refused", code: result.errorCode },
      ),
    });
  } catch (error) {
    return failed("send batch", error);
  }
}
