import { fileURLToPath } from 'node:url'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  server: { port: 3000 },
  resolve: {
    // The same `~` alias as jsconfig.json, which Vite does not read.
    alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [tanstackStart(), viteReact(), nitro()],
})
