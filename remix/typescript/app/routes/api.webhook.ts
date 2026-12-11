import { getClient, required } from '~/.server/config';
import { handleInbound } from '~/.server/inbound';
import type { Route } from './+types/api.webhook';

export async function action({ request }: Route.ActionArgs) {
  // The signature covers the exact bytes Prawnwire sent, so read the body as text and verify before parsing.
  const rawBody = await request.text();
  const status = await handleInbound(
    getClient(),
    rawBody,
    request.headers.get('prawnwire-signature') ?? undefined,
    required('PRAWNWIRE_WEBHOOK_SECRET'),
  );
  return new Response(null, { status });
}
