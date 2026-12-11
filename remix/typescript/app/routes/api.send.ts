import { from, getClient } from '~/.server/config';
import { failed, invalid, readJson } from '~/.server/respond';
import { escapeHtml, isEmail, isLine, isText } from '~/.server/validate';
import type { Route } from './+types/api.send';

export async function action({ request }: Route.ActionArgs) {
  const { to, subject, message } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[];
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
