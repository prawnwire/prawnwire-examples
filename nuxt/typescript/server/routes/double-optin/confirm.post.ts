export default defineEventHandler(async (event) => {
  const { token } = await readJson(event);
  const payload = readToken(token, required('DOUBLE_OPTIN_SECRET'));
  if (!payload) return page(event, 400, '<p>This link is not valid or has expired. Please subscribe again.</p>');

  try {
    await getClient().contacts.upsert({
      email: payload.email,
      name: payload.name,
      // The consent statement records how this person agreed. It is kept with the contact.
      consentStatement: `Confirmed by email link on ${new Date().toISOString()}`,
      tags: ['double-opt-in'],
    });
  } catch {
    console.error('subscribe failed');
    return page(event, 502, '<p>We could not subscribe you just now. Please try again.</p>');
  }
  return page(event, 200, '<p>You are subscribed. Thank you.</p>');
});
