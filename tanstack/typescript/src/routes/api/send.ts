import { createFileRoute } from '@tanstack/react-router'
import { from, getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { escapeHtml, isEmail, isLine, isText } from '~/lib/server/validate';

export const Route = createFileRoute('/api/send')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { to, subject, message } = await readJson(request);
        const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[];
        if (bad.length) return invalid(bad);

        try {
          const sent = await getClient().emails.send({
            from: from(),
            to,
            subject,
            html: `<p>${escapeHtml(message)}</p>`,
            text: message,
            tag: 'tanstack-send',
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed('send', error);
        }
      },
    },
  },
})
