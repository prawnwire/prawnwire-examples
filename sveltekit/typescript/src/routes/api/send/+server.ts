import type { RequestEvent } from './$types';
import { EMAIL_FROM } from '$app/env/private';
import { getClient } from '#lib/server/config.js';
import { failed, invalid, readJson } from '#lib/server/respond.js';
import { escapeHtml, isEmail, isLine, isText } from '#lib/server/validate.js';

export async function POST({ request }: RequestEvent) {
  const { to, subject, message } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.send({
      from: EMAIL_FROM,
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: 'sveltekit-send',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send', error);
  }
}
