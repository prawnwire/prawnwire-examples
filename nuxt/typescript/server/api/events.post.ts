export default defineEventHandler(async (event) => {
  const { email, plan } = await readJson(event);
  const bad = [!isEmail(email) && 'email', !isLine(plan, 40) && 'plan'].filter(Boolean) as string[];
  if (bad.length) return invalid(event, bad);

  try {
    const recorded = await getClient().events.send({
      name: 'plan_upgraded',
      email,
      properties: { plan },
    });
    return json(event, { id: recorded.id }, 201);
  } catch (error) {
    return failed(event, 'record event', error);
  }
});
