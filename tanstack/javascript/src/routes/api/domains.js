import { createFileRoute } from '@tanstack/react-router'
import { getClient } from '~/lib/server/config';
import { failed } from '~/lib/server/respond';

export const Route = createFileRoute('/api/domains')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const domains = await getClient().domains.list();
          return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
        } catch (error) {
          return failed('list domains', error);
        }
      },
    },
  },
})
