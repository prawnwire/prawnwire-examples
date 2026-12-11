import { OPTIN_TTL_SECONDS } from 'astro:env/server';
import { createHmac, timingSafeEqual } from "node:crypto";

const sign = (body, secret) => createHmac("sha256", secret).update(body).digest("base64url");

/** A link token: base64url(JSON payload) + "." + HMAC. The expiry is inside the signed payload. */
export function createToken(email, name, secret, ttlSeconds, now = Date.now()) {
  const payload = { email, name, exp: Math.floor(now / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** The payload when the signature is genuine and the token has not expired, otherwise null. */
export function readToken(token, secret, now = Date.now()) {
  if (typeof token !== "string") return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof payload.email !== "string" || typeof payload.exp !== "number") return null;
    return payload.exp * 1000 > now ? payload : null;
  } catch {
    return null;
  }
}

export const ttlSeconds = () => Number(OPTIN_TTL_SECONDS || 3600);
