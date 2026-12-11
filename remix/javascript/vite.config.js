import { fileURLToPath } from 'node:url';
import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [reactRouter()],
  resolve: {
    // The same `~` alias as jsconfig.json, which Vite does not read.
    alias: { '~': fileURLToPath(new URL('./app', import.meta.url)) },
  },
});
