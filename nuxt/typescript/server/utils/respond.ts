import { PrawnwireError } from 'prawnwire';
import type { H3Event } from 'h3';

/** Set the status and return the body, which Nitro sends as JSON. */
export function json<T>(event: H3Event, body: T, status = 200): T {
  setResponseStatus(event, status);
  return body;
}

export const invalid = (event: H3Event, fields: string[]) => json(event, { error: 'invalid_request', fields }, 400);

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
export function failed(event: H3Event, what: string, error: unknown, status = 502) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  return json(event, { error: `${what.replace(/ /g, '_')}_failed` }, status);
}

/** The JSON object of a request body, or an empty object when the body is missing or is not JSON. */
export async function readJson(event: H3Event): Promise<Record<string, any>> {
  try {
    const body = await readBody(event);
    return body !== null && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

/** A small HTML page, for the confirmation link that people open from their mail. */
export function page(event: H3Event, status: number, content: string) {
  setResponseStatus(event, status);
  setHeader(event, 'content-type', 'text/html; charset=utf-8');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Confirm your subscription</title></head><body><main><h1>Confirm your subscription</h1>${content}</main></body></html>`;
}
