import "server-only";
import { Prawnwire } from "prawnwire";

/** Read a setting the app cannot run without. The message names the variable, never its value. */
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} (see .env.example).`);
  return value;
}

let client: Prawnwire | undefined;

/**
 * One client per server process: it holds no per-request state and reads PRAWNWIRE_API_KEY itself.
 * It is created on first use, so `next build` needs no key. "server-only" makes the build fail if a client
 * component ever imports this file, which keeps the key out of the browser bundle.
 */
export const prawnwire = (): Prawnwire =>
  (client ??= new Prawnwire(undefined, { baseUrl: process.env.PRAWNWIRE_BASE_URL || undefined }));

export const from = () => required("EMAIL_FROM");
