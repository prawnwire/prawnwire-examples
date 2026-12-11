import { getClient } from '~/.server/config';
import { failed } from '~/.server/respond';

export async function loader() {
  try {
    const domains = await getClient().domains.list();
    return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    return failed('list domains', error);
  }
}
