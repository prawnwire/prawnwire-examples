import type { RequestEvent } from './$types';
import { EMAIL_FROM } from '$app/env/private';
import { getClient } from '#lib/server/config.js';
import { failed, invalid, readJson } from '#lib/server/respond.js';
import { isEmail, isLine } from '#lib/server/validate.js';

export async function POST({ request }: RequestEvent) {
  const { to, name, receiptId } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(name, 100) && 'name', !isLine(receiptId, 40) && 'receiptId'].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.sendWithTemplate({
      from: EMAIL_FROM,
      to,
      templateAlias: 'receipt',
      templateModel: { name, receipt_id: receiptId },
      tag: 'sveltekit-send-template',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send template', error);
  }
}
