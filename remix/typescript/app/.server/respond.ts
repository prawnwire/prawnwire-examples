import { PrawnwireError } from 'prawnwire';

/** The JSON object of a request body, or an empty object when the body is missing or is not JSON. */
export async function readJson(request: Request): Promise<Record<string, any>> {
  try {
    const body = await request.json();
    return body !== null && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

export const invalid = (fields: string[]) => Response.json({ error: 'invalid_request', fields }, { status: 400 });

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
export function failed(what: string, error: unknown, status = 502) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  return Response.json({ error: `${what.replace(/ /g, '_')}_failed` }, { status });
}

/** A small HTML page, for the confirmation link that people open from their mail. */
export function page(status: number, content: string) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Confirm your subscription</title></head><body><main><h1>Confirm your subscription</h1>${content}</main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}
