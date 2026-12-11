import { EMAIL_FROM } from 'astro:env/server';
import { getClient } from '../../lib/config';
import { failed, invalid, readJson } from '../../lib/respond';
import { escapeHtml, isEmail, isLine, isText } from '../../lib/validate';

export async function POST({ request }) {
  const { to, subject, message } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean);
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.send({
      from: EMAIL_FROM,
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: 'astro-send',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send', error);
  }
}
