export default defineEventHandler(async (event) => {
  const email = getQuery(event).email;
  if (!isEmail(email)) return invalid(event, ['email']);

  try {
    const { contacts } = await getClient().contacts.list({ email });
    return json(event, { contacts: contacts.map(({ id, status, tags }) => ({ id, status, tags })) });
  } catch (error) {
    return failed(event, 'find contact', error);
  }
});
