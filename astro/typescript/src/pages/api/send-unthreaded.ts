import type { APIRoute } from 'astro';
import { EMAIL_FROM } from 'astro:env/server';
import { randomUUID } from 'node:crypto';
import { getClient } from '../../lib/config';
import { failed, invalid, readJson } from '../../lib/respond';
import { isEmail, isLine, isText } from '../../lib/validate';

export const POST: APIRoute = async ({ request }) => {
  const { to, subject, message } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.send({
      from: EMAIL_FROM,
      to,
      subject,
      text: message,
      // A value that is new for every message keeps Gmail from grouping messages with the same subject.
      headers: { 'X-Entity-Ref-ID': randomUUID() },
      tag: 'astro-unthreaded',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send unthreaded', error);
  }
};
