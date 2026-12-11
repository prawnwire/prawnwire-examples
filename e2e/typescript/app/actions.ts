"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PrawnwireError } from "prawnwire";
import { prawnwire, required } from "@/lib/config";
import { sign, verify } from "@/lib/signed";

const LINK_TTL_SECONDS = 15 * 60;
const SESSION_TTL_SECONDS = 60 * 60;

type LinkPayload = { email: string; jti: string; exp: number };

export type SessionPayload = { email: string; exp: number };
export type SendState = { email?: string; error?: string };

// Links that were already used. In memory is enough for an example; use a table or Redis with more than one server.
const usedLinks = new Set<string>();

const isEmail = (value: string) => value.length <= 254 && /^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$/.test(value);

/** Email a one-time sign-in link. The link holds the address, a random id and an expiry, signed with LINK_SECRET. */
export async function requestLink(_previous: SendState, formData: FormData): Promise<SendState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!isEmail(email)) return { error: "Enter a valid email address." };

  const exp = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS;
  const token = sign({ email, jti: randomUUID(), exp } satisfies LinkPayload, required("LINK_SECRET"));
  const link = `${required("APP_URL")}/verify?token=${encodeURIComponent(token)}`;

  try {
    await prawnwire().emails.send({
      from: required("EMAIL_FROM"),
      to: email,
      subject: "Your sign-in link",
      html: `<p>Use this link to sign in. It works once, for 15 minutes.</p><p><a href="${link}">Sign in</a></p>`,
      text: `Use this link to sign in. It works once, for 15 minutes: ${link}`,
      tag: "e2e-sign-in",
    });
  } catch (error) {
    // Log the status and code only. The person sees a fixed message.
    if (error instanceof PrawnwireError) console.error(`sign-in email failed: status=${error.status} code=${error.code}`);
    return { error: "We could not send the email. Try again in a moment." };
  }
  return { email };
}

/** Called by the button on /verify. Checking the link here, not on page load, keeps mail scanners from using it up. */
export async function signIn(formData: FormData) {
  const payload = verify<LinkPayload>(String(formData.get("token") ?? ""), required("LINK_SECRET"));
  if (!payload || usedLinks.has(payload.jti)) redirect("/verify?error=invalid");
  usedLinks.add(payload.jti);

  const session = sign({ email: payload.email, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS } satisfies SessionPayload, required("SESSION_SECRET"));
  (await cookies()).set("session", session, {
    httpOnly: true,
    sameSite: "lax",
    secure: required("APP_URL").startsWith("https://"),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect("/");
}

export async function signOut() {
  (await cookies()).delete("session");
  redirect("/");
}
