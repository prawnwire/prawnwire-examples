import { index, route } from '@react-router/dev/routes';

export default [
  index('routes/home.jsx'),
  route('api/send', 'routes/api.send.js'),
  route('api/send-batch', 'routes/api.send-batch.js'),
  route('api/send-template', 'routes/api.send-template.js'),
  route('api/events', 'routes/api.events.js'),
  route('api/send-attachment', 'routes/api.send-attachment.js'),
  route('api/send-cid', 'routes/api.send-cid.js'),
  route('api/send-unthreaded', 'routes/api.send-unthreaded.js'),
  route('api/domains', 'routes/api.domains.js'),
  route('api/double-optin/subscribe', 'routes/api.double-optin.subscribe.js'),
  route('api/webhook', 'routes/api.webhook.js'),
  route('api/contacts', 'routes/api.contacts.js'),
  route('double-optin/confirm', 'routes/double-optin.confirm.js'),
];
