import { type Prawnwire, PrawnwireError, webhooks } from "prawnwire";
import type { AgentMessageReceivedData, WebhookEvent } from "prawnwire";

/** Event ids already answered. Use a shared store (Redis, a table) when more than one process runs. */
const handled = new Set<string>();

/**
 * Handle one delivery of the agent.message.received webhook. `rawBody` is the body exactly as it arrived:
 * the signature covers those bytes, so verify before parsing and never re-serialize a parsed body.
 * Returns the HTTP status to answer with.
 */
export async function handleInbound(
  prawnwire: Prawnwire,
  rawBody: string,
  signature: string | undefined,
  secret: string,
): Promise<number> {
  if (!webhooks.verifySignature(rawBody, signature ?? "", secret)) return 400;

  let event: WebhookEvent<AgentMessageReceivedData>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return 400;
  }
  // Other events, and an event we already answered (Prawnwire retries), need nothing more.
  if (event.type !== "agent.message.received" || handled.has(event.id)) return 204;

  const { mailbox, messageId } = event.data.detail;
  try {
    // The webhook carries only a pointer. Read the message to get its text and links.
    const mail = await prawnwire.agentMailboxes.messages.get(mailbox, messageId);
    // Never answer the mailbox's own mail: two agents replying to each other never stop.
    if (mail.from.every((sender) => sender.address !== mailbox)) {
      await prawnwire.agentMailboxes.messages.send(mailbox, {
        replyToMessageId: mail.id,
        text: `Thanks for your message "${mail.subject}". A person will read it and answer soon.`,
      });
    }
  } catch (error) {
    // Log the status and code only. A non 2xx answer makes Prawnwire deliver the event again.
    if (error instanceof PrawnwireError) console.error(`inbound failed: status=${error.status} code=${error.code}`);
    else console.error("inbound failed");
    return 500;
  }
  handled.add(event.id);
  return 204;
}
