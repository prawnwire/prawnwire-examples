import { building } from '$app/env';
import { defineEnvVars } from '@sveltejs/kit/env';

// Every setting is read when the app starts, not when it is built, and never reaches browser code.
// The build runs without them, so they are only checked when the server starts.
const required = (name: string) => (value: string | undefined) => {
  if (value) return value;
  if (building) return '';
  throw new Error(`Set ${name} (see .env.example).`);
};
const optional = (value: string | undefined) => value || undefined;

export const variables = defineEnvVars({
  PRAWNWIRE_API_KEY: { description: 'Your Prawnwire API key.', schema: required('PRAWNWIRE_API_KEY') },
  PRAWNWIRE_BASE_URL: { description: 'Optional API base URL.', schema: optional },
  EMAIL_FROM: { description: 'The sender, on a verified domain.', schema: required('EMAIL_FROM') },
  PRAWNWIRE_WEBHOOK_SECRET: { description: 'Signing secret of the agent webhook endpoint.', schema: required('PRAWNWIRE_WEBHOOK_SECRET') },
  DOUBLE_OPTIN_SECRET: { description: 'Signs the double opt-in links.', schema: required('DOUBLE_OPTIN_SECRET') },
  APP_URL: { description: 'The public address of this app.', schema: required('APP_URL') },
  OPTIN_TTL_SECONDS: { description: 'Optional: how long a confirmation link works, in seconds.', schema: optional },
});
