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
