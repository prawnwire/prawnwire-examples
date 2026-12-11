import { Prawnwire } from 'prawnwire';

/** Read a setting the app cannot run without. The message names the variable, never its value. */
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} (see .env.example).`);
  return value;
}

let client: Prawnwire | undefined;

/** One client for the whole process, made on first use. It holds no per-request state. */
export function getClient(): Prawnwire {
  client ??= new Prawnwire(required('PRAWNWIRE_API_KEY'), { baseUrl: process.env.PRAWNWIRE_BASE_URL || undefined });
  return client;
}

export const from = () => required('EMAIL_FROM');
