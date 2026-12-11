import { createFileRoute } from '@tanstack/react-router'
import { from, getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { isEmail } from '~/lib/server/validate';

export const Route = createFileRoute('/api/send-batch')({
  server: {
    handlers: {
      POST: async ({ request }) => {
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
              tag: 'tanstack-batch',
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
      },
    },
  },
})
