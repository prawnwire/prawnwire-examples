import { createHmac, timingSafeEqual } from "node:crypto";

const mac = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("base64url");

/** base64url(JSON) + "." + HMAC SHA-256. `exp` (unix seconds) is part of what is signed. */
export function sign<T extends { exp: number }>(payload: T, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(body, secret)}`;
}

/** The payload when the signature is genuine and `exp` has not passed, otherwise null. */
export function verify<T extends { exp: number }>(token: string | undefined, secret: string): T | null {
  const [body, signature, extra] = (token ?? "").split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(mac(body, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
    return typeof payload.exp === "number" && payload.exp * 1000 > Date.now() ? payload : null;
  } catch {
    return null;
  }
}
