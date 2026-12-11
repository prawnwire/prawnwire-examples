import type { APIRoute } from 'astro';
import { PRAWNWIRE_WEBHOOK_SECRET } from 'astro:env/server';
import { getClient } from '../../lib/config';
import { handleInbound } from '../../lib/inbound';

export const POST: APIRoute = async ({ request }) => {
  // The signature covers the exact bytes Prawnwire sent, so read the body as text and verify before parsing.
  const rawBody = await request.text();
  const status = await handleInbound(
    getClient(),
    rawBody,
    request.headers.get('prawnwire-signature') ?? undefined,
    PRAWNWIRE_WEBHOOK_SECRET,
  );
  return new Response(null, { status });
};
