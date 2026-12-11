import dotenv from "dotenv";
import { Prawnwire, PrawnwireError } from "prawnwire";

// Read .env when there is one. Real environment variables win.
dotenv.config({ quiet: true });

/** Read a setting the app cannot run without. The message names the variable, never its value. */
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} (see .env.example).`);
  return value;
}

/** One client for the whole process: it holds no per-request state. It reads PRAWNWIRE_API_KEY itself. */
export function createClient(): Prawnwire {
  return new Prawnwire(undefined, { baseUrl: process.env.PRAWNWIRE_BASE_URL || undefined });
}

/** For the example scripts: print what the API answered (status and code, not the key) and stop. */
export function exitWith(error: unknown): never {
  if (error instanceof PrawnwireError) console.error(`Prawnwire answered ${error.status} ${error.code}: ${error.message}`);
  else console.error(error instanceof Error ? error.message : "Unexpected error");
  process.exit(1);
}

export const from = () => required("EMAIL_FROM");
export const defaultTo = () => required("EMAIL_TO");
