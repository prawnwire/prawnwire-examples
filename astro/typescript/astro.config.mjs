import node from '@astrojs/node';
import { defineConfig, envField } from 'astro/config';

export default defineConfig({
  // Every route runs on the server, so the API key never reaches a browser.
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  // Settings are read when the server starts. They are secrets: only server code can import them.
  env: {
    schema: {
      PRAWNWIRE_API_KEY: envField.string({ context: 'server', access: 'secret' }),
      PRAWNWIRE_BASE_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      EMAIL_FROM: envField.string({ context: 'server', access: 'secret' }),
      PRAWNWIRE_WEBHOOK_SECRET: envField.string({ context: 'server', access: 'secret' }),
      DOUBLE_OPTIN_SECRET: envField.string({ context: 'server', access: 'secret' }),
      APP_URL: envField.string({ context: 'server', access: 'secret' }),
      OPTIN_TTL_SECONDS: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
});
