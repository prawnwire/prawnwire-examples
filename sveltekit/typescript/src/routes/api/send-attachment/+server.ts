import type { RequestEvent } from './$types';
import { EMAIL_FROM } from '$app/env/private';
import { getClient } from '#lib/server/config.js';
import { failed, invalid, readJson } from '#lib/server/respond.js';
import { isEmail } from '#lib/server/validate.js';

export async function POST({ request }: RequestEvent) {
  const { to } = await readJson(request);
  if (!isEmail(to)) return invalid(['to']);

  try {
    const sent = await getClient().emails.send({
      from: EMAIL_FROM,
      to,
      subject: 'Your report',
      text: 'The report is attached.',
      // Bytes are base64 encoded for you. A string is taken to be base64 already.
      attachments: [{ filename: 'report.csv', content: Buffer.from('name,plan\nGrace Example,pro\n'), contentType: 'text/csv' }],
      tag: 'sveltekit-attachment',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send attachment', error);
  }
}
