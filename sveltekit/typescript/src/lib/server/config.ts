import { PRAWNWIRE_API_KEY, PRAWNWIRE_BASE_URL } from '$app/env/private';
import { Prawnwire } from 'prawnwire';

let client: Prawnwire | undefined;

/** One client for the whole process, made on first use. It holds no per-request state. */
export function getClient(): Prawnwire {
  client ??= new Prawnwire(PRAWNWIRE_API_KEY, { baseUrl: PRAWNWIRE_BASE_URL });
  return client;
}
