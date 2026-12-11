import { defineConfig } from 'vite'
import type { UserConfig } from 'vite'

import redwood from '@redwoodjs/vite'

const viteConfig: UserConfig = {
  plugins: [redwood()],
}

export default defineConfig(viteConfig)
