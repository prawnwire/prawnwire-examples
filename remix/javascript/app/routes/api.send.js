import { from, getClient } from '~/.server/config';
import { failed, invalid, readJson } from '~/.server/respond';
import { escapeHtml, isEmail, isLine, isText } from '~/.server/validate';

export async function action({ request }) {
  const { to, subject, message } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean);
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.send({
      from: from(),
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: 'remix-send',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send', error);
  }
}
