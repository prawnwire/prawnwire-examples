import { createFileRoute } from '@tanstack/react-router'
import { from, getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { isEmail } from '~/lib/server/validate';

export const Route = createFileRoute('/api/send-attachment')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { to } = await readJson(request);
        if (!isEmail(to)) return invalid(['to']);

        try {
          const sent = await getClient().emails.send({
            from: from(),
            to,
            subject: 'Your report',
            text: 'The report is attached.',
            // Bytes are base64 encoded for you. A string is taken to be base64 already.
            attachments: [{ filename: 'report.csv', content: Buffer.from('name,plan\nGrace Example,pro\n'), contentType: 'text/csv' }],
            tag: 'tanstack-attachment',
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed('send attachment', error);
        }
      },
    },
  },
})
