import { randomUUID } from "node:crypto";
import { createClient, defaultTo, exitWith, from } from "../src/lib/config.js";

const prawnwire = createClient();

// Gmail groups messages to one person that share a subject into one conversation. For mail where each
// message stands alone (alerts, receipts, codes), give every message its own value in a header Gmail
// does not show. X-Entity-Ref-ID is the usual choice.
try {
  for (const attempt of [1, 2]) {
    const sent = await prawnwire.emails.send({
      from: from(),
      to: defaultTo(),
      subject: "Your daily alert",
      text: `Alert number ${attempt}. It should not be grouped with the other one.`,
      headers: { "X-Entity-Ref-ID": randomUUID() },
      tag: "prevent-threading",
    });
    console.log(`Queued alert ${attempt}:`, sent.messageId);
  }
} catch (error) {
  exitWith(error);
}
