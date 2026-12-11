import { DOUBLE_OPTIN_SECRET } from '$app/env/private';
import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getClient } from '#lib/server/config.js';
import { readToken } from '#lib/server/token.js';

// The emailed link opens this page. It only shows a button: a mail scanner that prefetches links
// would otherwise subscribe people who never clicked.
export const load: PageServerLoad = ({ request, url }) => {
  const token = url.searchParams.get('token') ?? '';
  // After the button is pressed the page renders again for the POST, and then the token is in the form body.
  if (request.method === 'GET' && !readToken(token, DOUBLE_OPTIN_SECRET)) {
    error(400, 'This link is not valid or has expired. Please subscribe again.');
  }
  return { token };
};

export const actions: Actions = {
  default: async ({ request }) => {
    const token = (await request.formData()).get('token');
    const payload = readToken(token, DOUBLE_OPTIN_SECRET);
    if (!payload) return fail(400, { message: 'This link is not valid or has expired. Please subscribe again.' });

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
      return fail(502, { message: 'We could not subscribe you just now. Please try again.' });
    }
    return { subscribed: true };
  },
};
