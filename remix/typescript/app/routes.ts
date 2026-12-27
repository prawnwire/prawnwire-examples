import { index, route, type RouteConfig } from '@react-router/dev/routes';

export default [
  index('routes/home.tsx'),
  route('api/send', 'routes/api.send.ts'),
  route('api/send-batch', 'routes/api.send-batch.ts'),
  route('api/send-template', 'routes/api.send-template.ts'),
  route('api/events', 'routes/api.events.ts'),
  route('api/send-attachment', 'routes/api.send-attachment.ts'),
  route('api/send-cid', 'routes/api.send-cid.ts'),
  route('api/send-unthreaded', 'routes/api.send-unthreaded.ts'),
  route('api/domains', 'routes/api.domains.ts'),
  route('api/double-optin/subscribe', 'routes/api.double-optin.subscribe.ts'),
  route('api/webhook', 'routes/api.webhook.ts'),
  route('api/contacts', 'routes/api.contacts.ts'),
  route('double-optin/confirm', 'routes/double-optin.confirm.ts'),
] satisfies RouteConfig;
