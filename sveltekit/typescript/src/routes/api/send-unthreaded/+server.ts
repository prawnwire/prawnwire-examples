import type { RequestEvent } from './$types';
import { EMAIL_FROM } from '$app/env/private';
import { randomUUID } from 'node:crypto';
import { getClient } from '#lib/server/config.js';
import { failed, invalid, readJson } from '#lib/server/respond.js';
import { isEmail, isLine, isText } from '#lib/server/validate.js';

export async function POST({ request }: RequestEvent) {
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
      tag: 'sveltekit-unthreaded',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send unthreaded', error);
  }
}
