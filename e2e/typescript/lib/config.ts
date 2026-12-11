import "server-only";
import { Prawnwire } from "prawnwire";

/** Read a setting the app cannot run without. The message names the variable, never its value. */
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} (see .env.example).`);
  return value;
}

let client: Prawnwire | undefined;

/** One client per server process. "server-only" keeps the API key out of the browser bundle. */
export const prawnwire = (): Prawnwire =>
  (client ??= new Prawnwire(undefined, { baseUrl: process.env.PRAWNWIRE_BASE_URL || undefined }));
