import { PrawnwireError } from 'prawnwire';

/** Set the status and return the body, which Nitro sends as JSON. */
export function json(event, body, status = 200) {
  setResponseStatus(event, status);
  return body;
}

export const invalid = (event, fields) => json(event, { error: 'invalid_request', fields }, 400);

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
export function failed(event, what, error, status = 502) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  return json(event, { error: `${what.replace(/ /g, '_')}_failed` }, status);
}

/** The JSON object of a request body, or an empty object when the body is missing or is not JSON. */
export async function readJson(event) {
  try {
    const body = await readBody(event);
    return body !== null && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

/** A small HTML page, for the confirmation link that people open from their mail. */
export function page(event, status, content) {
  setResponseStatus(event, status);
  setHeader(event, 'content-type', 'text/html; charset=utf-8');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Confirm your subscription</title></head><body><main><h1>Confirm your subscription</h1>${content}</main></body></html>`;
}
