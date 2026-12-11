import { PrawnwireError } from 'prawnwire';

/** The JSON object of a request body, or an empty object when the body is missing or is not JSON. */
export async function readJson(request) {
  try {
    const body = await request.json();
    return body !== null && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

export const invalid = (fields) => Response.json({ error: 'invalid_request', fields }, { status: 400 });

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
export function failed(what, error, status = 502) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  return Response.json({ error: `${what.replace(/ /g, '_')}_failed` }, { status });
}

/** A small HTML page, for the confirmation link that people open from their mail. */
export function page(status, content) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Confirm your subscription</title></head><body><main><h1>Confirm your subscription</h1>${content}</main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

/**
 * Redwood functions receive an API Gateway style event. This turns the event into a standard Request
 * and the Response a route returns into the object Redwood expects, so the routes read like the other examples.
 */
export function webHandler(route) {
  return async (event) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(event.queryStringParameters ?? {})) if (value !== undefined) query.set(key, value);
    const headers = new Headers();
    for (const [key, value] of Object.entries(event.headers ?? {})) if (value !== undefined) headers.set(key, value);
    const hasBody = event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD';
    const request = new Request(`http://${headers.get('host') ?? 'localhost'}${event.path}?${query}`, {
      method: event.httpMethod,
      headers,
      body: hasBody ? rawBodyOf(event) : undefined,
    });
    const response = await route(request);
    return {
      statusCode: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    };
  };
}

/** The body exactly as it arrived. Redwood base64 encodes a body that is not text. */
export function rawBodyOf(event) {
  if (!event.body) return '';
  return event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
}
