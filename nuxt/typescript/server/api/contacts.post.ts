export default defineEventHandler(async (event) => {
  const { email, name, consent } = await readJson(event);
  // Only add someone who agreed: the form must say so, and the statement says how.
  if (!isEmail(email) || consent !== true || (name !== undefined && !isLine(name, 100))) return invalid(event, ['email', 'name', 'consent']);

  try {
    const { created, contact } = await getClient().contacts.upsert({
      email,
      name,
      consentStatement: 'Ticked the newsletter box on the sign-up form',
      tags: ['newsletter'],
    });
    return json(event, { id: contact.id, status: contact.status }, created ? 201 : 200);
  } catch (error) {
    return failed(event, 'add contact', error);
  }
});
