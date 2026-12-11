import type { RequestEvent } from './$types';
import { EMAIL_FROM } from '$app/env/private';
import { getClient } from '#lib/server/config.js';
import { failed, invalid, readJson } from '#lib/server/respond.js';
import { isEmail } from '#lib/server/validate.js';

// A 1x1 PNG. Use your own logo in real mail.
const logo = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

export async function POST({ request }: RequestEvent) {
  const { to } = await readJson(request);
  if (!isEmail(to)) return invalid(['to']);

  try {
    const sent = await getClient().emails.send({
      from: EMAIL_FROM,
      to,
      subject: 'An inline image',
      // The HTML points at the attachment's contentId with the cid: scheme.
      html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
      text: 'Our logo is shown in the HTML version of this message.',
      attachments: [{ filename: 'logo.png', content: logo, contentType: 'image/png', contentId: 'logo' }],
      tag: 'sveltekit-cid',
    });
    return Response.json({ id: sent.messageId }, { status: 202 });
  } catch (error) {
    return failed('send cid', error);
  }
}
