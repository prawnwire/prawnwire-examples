import { randomUUID } from 'node:crypto';
import { from, getClient } from '~/.server/config';
import { failed, invalid, readJson } from '~/.server/respond';
import { isEmail, isLine, isText } from '~/.server/validate';
import type { Route } from './+types/api.send-unthreaded';

export async function action({ request }: Route.ActionArgs) {
  const { to, subject, message } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.send({
      from: from(),
      to,
      subject,
      text: message,
      // A value that is new for every message keeps Gmail from grouping messages with the same subject.
      headers: { 'X-Entity-Ref-ID': randomUUID() },
      tag: 'remix-unthreaded',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send unthreaded', error);
  }
}
