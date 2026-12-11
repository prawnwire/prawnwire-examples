import type { RequestEvent } from './$types';
import { PRAWNWIRE_WEBHOOK_SECRET } from '$app/env/private';
import { getClient } from '#lib/server/config.js';
import { handleInbound } from '#lib/server/inbound.js';

export async function POST({ request }: RequestEvent) {
  // The signature covers the exact bytes Prawnwire sent, so read the body as text and verify before parsing.
  const rawBody = await request.text();
  const status = await handleInbound(
    getClient(),
    rawBody,
    request.headers.get('prawnwire-signature') ?? undefined,
    PRAWNWIRE_WEBHOOK_SECRET,
  );
  return new Response(null, { status });
}
