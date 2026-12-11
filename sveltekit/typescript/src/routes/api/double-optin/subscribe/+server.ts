import type { RequestEvent } from './$types';
import { APP_URL, DOUBLE_OPTIN_SECRET, EMAIL_FROM } from '$app/env/private';
import { getClient } from '#lib/server/config.js';
import { failed, invalid, readJson } from '#lib/server/respond.js';
import { escapeHtml, isEmail, isLine } from '#lib/server/validate.js';
import { createToken, ttlSeconds } from '#lib/server/token.js';

export async function POST({ request }: RequestEvent) {
  const { email, name } = await readJson(request);
  if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(['email', 'name']);

  // The link carries a signed token with the address and an expiry. Nothing is stored until it is confirmed.
  const token = createToken(email, name ?? null, DOUBLE_OPTIN_SECRET, ttlSeconds());
  const link = `${APP_URL}/double-optin/confirm?token=${encodeURIComponent(token)}`;
  try {
    await getClient().emails.send({
      from: EMAIL_FROM,
      to: email,
      subject: 'Confirm your subscription',
      html: `<p>Hi ${escapeHtml(name ?? 'there')},</p><p><a href="${link}">Confirm your subscription</a></p>`,
      text: `Confirm your subscription: ${link}`,
      tag: 'sveltekit-double-optin',
    });
    // The same answer whether or not the address is already subscribed: the form leaks nothing.
    return Response.json({ status: 'confirmation_sent' }, { status: 202 });
  } catch (error) {
    return failed('send confirmation', error);
  }
}
