import { createFileRoute } from '@tanstack/react-router'
import { from, getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { isEmail, isLine } from '~/lib/server/validate';

export const Route = createFileRoute('/api/send-template')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { to, name, receiptId } = await readJson(request);
        const bad = [!isEmail(to) && 'to', !isLine(name, 100) && 'name', !isLine(receiptId, 40) && 'receiptId'].filter(Boolean) as string[];
        if (bad.length) return invalid(bad);

        try {
          const sent = await getClient().emails.sendWithTemplate({
            from: from(),
            to,
            templateAlias: 'receipt',
            templateModel: { name, receipt_id: receiptId },
            tag: 'tanstack-send-template',
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed('send template', error);
        }
      },
    },
  },
})
