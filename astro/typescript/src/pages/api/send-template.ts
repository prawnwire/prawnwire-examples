import type { APIRoute } from 'astro';
import { EMAIL_FROM } from 'astro:env/server';
import { getClient } from '../../lib/config';
import { failed, invalid, readJson } from '../../lib/respond';
import { isEmail, isLine } from '../../lib/validate';

export const POST: APIRoute = async ({ request }) => {
  const { to, name, receiptId } = await readJson(request);
  const bad = [!isEmail(to) && 'to', !isLine(name, 100) && 'name', !isLine(receiptId, 40) && 'receiptId'].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const sent = await getClient().emails.sendWithTemplate({
      from: EMAIL_FROM,
      to,
      templateAlias: 'receipt',
      templateModel: { name, receipt_id: receiptId },
      tag: 'astro-send-template',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send template', error);
  }
};
