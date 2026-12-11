import { getClient } from '~/.server/config';
import { failed } from '~/.server/respond';
import type { Route } from './+types/api.domains';

export async function loader(_: Route.LoaderArgs) {
  try {
    const domains = await getClient().domains.list();
    return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    return failed('list domains', error);
  }
}
