import { createFileRoute } from '@tanstack/react-router'
import { getClient, required } from '~/lib/server/config';
import { escapeHtml } from '~/lib/server/validate';
import { readToken } from '~/lib/server/token';
import { page } from '~/lib/server/respond';

export const Route = createFileRoute('/double-optin/confirm')({
  server: {
    handlers: {
      // The emailed link opens this page. It only shows a button: a mail scanner that prefetches links
      // would otherwise subscribe people who never clicked.
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get('token');
        if (!readToken(token, required('DOUBLE_OPTIN_SECRET'))) {
          return page(400, '<p>This link is not valid or has expired. Please subscribe again.</p>');
        }
        return page(
          200,
          `<form method="post" action="/double-optin/confirm"><input type="hidden" name="token" value="${escapeHtml(String(token))}"><button type="submit">Confirm my subscription</button></form>`,
        );
      },
      POST: async ({ request }) => {
        const form = await request.formData().catch(() => null);
        const payload = readToken(form?.get('token'), required('DOUBLE_OPTIN_SECRET'));
        if (!payload) return page(400, '<p>This link is not valid or has expired. Please subscribe again.</p>');

        try {
          await getClient().contacts.upsert({
            email: payload.email,
            name: payload.name,
            // The consent statement records how this person agreed. It is kept with the contact.
            consentStatement: `Confirmed by email link on ${new Date().toISOString()}`,
            tags: ['double-opt-in'],
          });
        } catch {
          console.error('subscribe failed');
          return page(502, '<p>We could not subscribe you just now. Please try again.</p>');
        }
        return page(200, '<p>You are subscribed. Thank you.</p>');
      },
    },
  },
})
