import { from, getClient } from '~/.server/config';
import { failed, invalid, readJson } from '~/.server/respond';
import { isEmail } from '~/.server/validate';
import type { Route } from './+types/api.send-batch';

export async function action({ request }: Route.ActionArgs) {
  const { recipients } = await readJson(request);
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 50 || !recipients.every(isEmail)) {
    return invalid(['recipients']);
  }

  try {
    const results = await getClient().emails.sendBatch(
      recipients.map((to) => ({
        from: from(),
        to,
        subject: 'Your weekly summary',
        text: 'Here is what happened this week.',
        tag: 'remix-batch',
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
