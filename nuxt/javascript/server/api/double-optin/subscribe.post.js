export default defineEventHandler(async (event) => {
  const { email, name } = await readJson(event);
  if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(event, ['email', 'name']);

  // The link carries a signed token with the address and an expiry. Nothing is stored until it is confirmed.
  const token = createToken(email, name ?? null, required('DOUBLE_OPTIN_SECRET'), ttlSeconds());
  const link = `${required('APP_URL')}/double-optin/confirm?token=${encodeURIComponent(token)}`;
  try {
    await getClient().emails.send({
      from: from(),
      to: email,
      subject: 'Confirm your subscription',
      html: `<p>Hi ${escapeHtml(name ?? 'there')},</p><p><a href="${link}">Confirm your subscription</a></p>`,
      text: `Confirm your subscription: ${link}`,
      tag: 'nuxt-double-optin',
    });
    // The same answer whether or not the address is already subscribed: the form leaks nothing.
    return json(event, { status: 'confirmation_sent' }, 202);
  } catch (error) {
    return failed(event, 'send confirmation', error);
  }
});
