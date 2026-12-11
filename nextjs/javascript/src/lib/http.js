import { PrawnwireError } from "prawnwire";

/** The JSON body, or an empty object when there is none or it is not JSON. Validation then refuses it. */
export const jsonBody = (request) => request.json().catch(() => ({}));

export const invalid = (fields) => Response.json({ error: "invalid_request", fields }, { status: 400 });

/** Log what went wrong without the message body or the key, and give the caller a fixed answer. */
export function failed(what, error) {
  if (error instanceof PrawnwireError) console.error(`${what} failed: status=${error.status} code=${error.code}`);
  else console.error(`${what} failed`);
  return Response.json({ error: `${what.replace(/ /g, "_")}_failed` }, { status: 502 });
}

export const html = (body, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
