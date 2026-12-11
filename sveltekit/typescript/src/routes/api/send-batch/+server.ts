import type { RequestEvent } from './$types';
import { EMAIL_FROM } from '$app/env/private';
import { getClient } from '#lib/server/config.js';
import { failed, invalid, readJson } from '#lib/server/respond.js';
import { isEmail } from '#lib/server/validate.js';

export async function POST({ request }: RequestEvent) {
  const { recipients } = await readJson(request);
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 50 || !recipients.every(isEmail)) {
    return invalid(['recipients']);
  }

  try {
    const results = await getClient().emails.sendBatch(
      recipients.map((to) => ({
        from: EMAIL_FROM,
        to,
        subject: 'Your weekly summary',
        text: 'Here is what happened this week.',
        tag: 'sveltekit-batch',
      })),
    );
    // The batch call succeeds even when some messages are refused: report each one.
    return Response.json({
      results: results.map((result, index) =>
        result.ok
          ? { to: recipients[index], status: 'sent', id: result.messageId }
          : { to: recipients[index], status: 'refused', code: result.errorCode },
      ),
    });
  } catch (error) {
    return failed('send batch', error);
  }
}
