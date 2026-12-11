import { createFileRoute } from '@tanstack/react-router'
import { getClient, required } from '~/lib/server/config';
import { handleInbound } from '~/lib/server/inbound';

export const Route = createFileRoute('/api/webhook')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // The signature covers the exact bytes Prawnwire sent, so read the body as text and verify before parsing.
        const rawBody = await request.text();
        const status = await handleInbound(
          getClient(),
          rawBody,
          request.headers.get('prawnwire-signature') ?? undefined,
          required('PRAWNWIRE_WEBHOOK_SECRET'),
        );
        return new Response(null, { status });
      },
    },
  },
})
