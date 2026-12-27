import { from, getClient } from '~/.server/config';
import { failed, invalid, readJson } from '~/.server/respond';
import { isEmail, isLine } from '~/.server/validate';
import type { Route } from './+types/api.send';

export async function action({ request }: Route.ActionArgs) {
  const { to, name, receiptId } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(name, 100) && 'name', !isLine(receiptId, 40) && 'receiptId'].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.sendWithTemplate({
      from: from(),
      to,
      templateAlias: 'receipt',
      templateModel: { name, receipt_id: receiptId },
      tag: 'remix-send-template',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send template', error);
  }
}
