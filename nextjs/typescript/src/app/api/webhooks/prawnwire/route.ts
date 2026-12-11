import { prawnwire, required } from "@/lib/config";
import { handleInbound } from "@/lib/inbound";

export async function POST(request: Request) {
  // text() gives the body exactly as it arrived: the signature covers those bytes. Do not use request.json().
  const rawBody = await request.text();
  const status = await handleInbound(
    prawnwire(),
    rawBody,
    request.headers.get("prawnwire-signature") ?? undefined,
    required("PRAWNWIRE_WEBHOOK_SECRET"),
  );
  return new Response(null, { status });
}
