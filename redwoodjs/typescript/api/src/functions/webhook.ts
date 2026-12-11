import type { APIGatewayProxyEvent } from 'aws-lambda'
import { rawBodyOf } from 'src/lib/respond'
import { getClient, required } from 'src/lib/config'
import { handleInbound } from 'src/lib/inbound'

export const handler = async (event: APIGatewayProxyEvent) => {
  // The signature covers the exact bytes Prawnwire sent, so take the raw body and verify before parsing.
  const rawBody = rawBodyOf(event)
  const status = await handleInbound(
    getClient(),
    rawBody,
    event.headers['prawnwire-signature'],
    required('PRAWNWIRE_WEBHOOK_SECRET'),
  )
  return { statusCode: status }
}
