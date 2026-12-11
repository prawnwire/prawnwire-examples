import type { APIRoute } from 'astro';
import { getClient } from '../../lib/config';
import { failed } from '../../lib/respond';

export const GET: APIRoute = async () => {
  try {
    const domains = await getClient().domains.list();
    return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    return failed('list domains', error);
  }
};
