import { getClient } from '#lib/server/config.js';
import { failed } from '#lib/server/respond.js';

export async function GET() {
  try {
    const domains = await getClient().domains.list();
    return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    return failed('list domains', error);
  }
}
