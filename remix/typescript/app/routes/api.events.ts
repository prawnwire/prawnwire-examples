import { getClient } from '~/.server/config';
import { failed, invalid, readJson } from '~/.server/respond';
import { isEmail, isLine } from '~/.server/validate';
import type { Route } from './+types/api.send';

export async function action({ request }: Route.ActionArgs) {
  const { email, plan } = await readJson(request);
  const bad = [!isEmail(email) && 'email', !isLine(plan, 40) && 'plan'].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const recorded = await getClient().events.send({
      name: 'plan_upgraded',
      email,
      properties: { plan },
    });
    return Response.json({ id: recorded.id }, { status: 201 });
  } catch (error) {
    return failed('record event', error);
  }
}
