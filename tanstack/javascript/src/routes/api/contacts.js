import { createFileRoute } from '@tanstack/react-router'
import { getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { isEmail, isLine } from '~/lib/server/validate';

export const Route = createFileRoute('/api/contacts')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { email, name, consent } = await readJson(request);
        // Only add someone who agreed: the form must say so, and the statement says how.
        if (!isEmail(email) || consent !== true || (name !== undefined && !isLine(name, 100))) return invalid(['email', 'name', 'consent']);

        try {
          const { created, contact } = await getClient().contacts.upsert({
            email,
            name,
            consentStatement: 'Ticked the newsletter box on the sign-up form',
            tags: ['newsletter'],
          });
          return Response.json({ id: contact.id, status: contact.status }, { status: created ? 201 : 200 });
        } catch (error) {
          return failed('add contact', error);
        }
      },
      GET: async ({ request }) => {
        const email = new URL(request.url).searchParams.get('email');
        if (!isEmail(email)) return invalid(['email']);

        try {
          const { contacts } = await getClient().contacts.list({ email });
          return Response.json({ contacts: contacts.map(({ id, status, tags }) => ({ id, status, tags })) });
        } catch (error) {
          return failed('find contact', error);
        }
      },
    },
  },
})
