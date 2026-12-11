import { createFileRoute } from '@tanstack/react-router'
import { randomUUID } from 'node:crypto';
import { from, getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { isEmail, isLine, isText } from '~/lib/server/validate';

export const Route = createFileRoute('/api/send-unthreaded')({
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
            text: message,
            // A value that is new for every message keeps Gmail from grouping messages with the same subject.
            headers: { 'X-Entity-Ref-ID': randomUUID() },
            tag: 'tanstack-unthreaded',
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed('send unthreaded', error);
        }
      },
    },
  },
})
