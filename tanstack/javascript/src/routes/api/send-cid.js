import { createFileRoute } from '@tanstack/react-router'
import { from, getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { isEmail } from '~/lib/server/validate';

// A 1x1 PNG. Use your own logo in real mail.
const logo = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

export const Route = createFileRoute('/api/send-cid')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { to } = await readJson(request);
        if (!isEmail(to)) return invalid(['to']);

        try {
          const sent = await getClient().emails.send({
            from: from(),
            to,
            subject: 'An inline image',
            // The HTML points at the attachment's contentId with the cid: scheme.
            html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
            text: 'Our logo is shown in the HTML version of this message.',
            attachments: [{ filename: 'logo.png', content: logo, contentType: 'image/png', contentId: 'logo' }],
            tag: 'tanstack-cid',
          });
          return Response.json({ id: sent.messageId }, { status: 202 });
        } catch (error) {
          return failed('send cid', error);
        }
      },
    },
  },
})
