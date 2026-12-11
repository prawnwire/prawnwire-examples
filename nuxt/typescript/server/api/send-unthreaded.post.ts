import { randomUUID } from 'node:crypto';

export default defineEventHandler(async (event) => {
  const { to, subject, message } = await readJson(event);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[];
  if (bad.length) return invalid(event, bad);

  try {
    const sent = await getClient().emails.send({
      from: from(),
      to,
      subject,
      text: message,
      // A value that is new for every message keeps Gmail from grouping messages with the same subject.
      headers: { 'X-Entity-Ref-ID': randomUUID() },
      tag: 'nuxt-unthreaded',
    });
    return json(event, { id: sent.messageId }, 202);
  } catch (error) {
    return failed(event, 'send unthreaded', error);
  }
});
