import { createFileRoute } from '@tanstack/react-router'
import { from, getClient, required } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { escapeHtml, isEmail, isLine } from '~/lib/server/validate';
import { createToken, ttlSeconds } from '~/lib/server/token';

export const Route = createFileRoute('/api/double-optin/subscribe')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { email, name } = await readJson(request);
        if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(['email', 'name']);

        // The link carries a signed token with the address and an expiry. Nothing is stored until it is confirmed.
        const token = createToken(email, name ?? null, required('DOUBLE_OPTIN_SECRET'), ttlSeconds());
        const link = `${required('APP_URL')}/double-optin/confirm?token=${encodeURIComponent(token)}`;
        try {
          await getClient().emails.send({
            from: from(),
            to: email,
            subject: 'Confirm your subscription',
            html: `<p>Hi ${escapeHtml(name ?? 'there')},</p><p><a href="${link}">Confirm your subscription</a></p>`,
            text: `Confirm your subscription: ${link}`,
            tag: 'tanstack-double-optin',
          });
          // The same answer whether or not the address is already subscribed: the form leaks nothing.
          return Response.json({ status: 'confirmation_sent' }, { status: 202 });
        } catch (error) {
          return failed('send confirmation', error);
        }
      },
    },
  },
})
