import { getClient, required } from '~/.server/config';
import { page } from '~/.server/respond';
import { escapeHtml } from '~/.server/validate';
import { readToken } from '~/.server/token';
import type { Route } from './+types/double-optin.confirm';

// The emailed link opens this page. It only shows a button: a mail scanner that prefetches links
// would otherwise subscribe people who never clicked.
export async function loader({ request }: Route.LoaderArgs) {
  const token = new URL(request.url).searchParams.get('token');
  if (!readToken(token, required('DOUBLE_OPTIN_SECRET'))) {
    return page(400, '<p>This link is not valid or has expired. Please subscribe again.</p>');
  }
  return page(
    200,
    `<form method="post" action="/double-optin/confirm"><input type="hidden" name="token" value="${escapeHtml(String(token))}"><button type="submit">Confirm my subscription</button></form>`,
  );
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData().catch(() => null);
  const payload = readToken(form?.get('token'), required('DOUBLE_OPTIN_SECRET'));
  if (!payload) return page(400, '<p>This link is not valid or has expired. Please subscribe again.</p>');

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
    return page(502, '<p>We could not subscribe you just now. Please try again.</p>');
  }
  return page(200, '<p>You are subscribed. Thank you.</p>');
}
