import { createFileRoute } from '@tanstack/react-router'
import { getClient } from '~/lib/server/config';
import { failed, invalid, readJson } from '~/lib/server/respond';
import { isEmail, isLine } from '~/lib/server/validate';

export const Route = createFileRoute('/api/events')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { email, plan } = await readJson(request);
        const bad = [!isEmail(email) && 'email', !isLine(plan, 40) && 'plan'].filter(Boolean) as string[];
        if (bad.length) return invalid(bad);

        try {
          const recorded = await getClient().events.send({
            name: 'plan_upgraded',
            email,
            properties: { plan },
          });
          return Response.json({ id: recorded.id }, { status: 201 });
        } catch (error) {
          return failed('record event', error);
        }
      },
    },
  },
})
