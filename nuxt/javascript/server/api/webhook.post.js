export default defineEventHandler(async (event) => {
  // The signature covers the exact bytes Prawnwire sent, so read the raw body and verify before parsing.
  const rawBody = (await readRawBody(event, 'utf8')) ?? '';
  const status = await handleInbound(
    getClient(),
    rawBody,
    getHeader(event, 'prawnwire-signature'),
    required('PRAWNWIRE_WEBHOOK_SECRET'),
  );
  setResponseStatus(event, status);
  return null;
});
