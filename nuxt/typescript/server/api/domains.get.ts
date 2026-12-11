export default defineEventHandler(async (event) => {
  try {
    const domains = await getClient().domains.list();
    return json(event, { domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    return failed(event, 'list domains', error);
  }
});
