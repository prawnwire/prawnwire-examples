import type { APIRoute } from 'astro';
import { EMAIL_FROM } from 'astro:env/server';
import { getClient } from '../../lib/config';
import { failed, invalid, readJson } from '../../lib/respond';
import { isEmail } from '../../lib/validate';

export const POST: APIRoute = async ({ request }) => {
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
        tag: 'astro-batch',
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
};
