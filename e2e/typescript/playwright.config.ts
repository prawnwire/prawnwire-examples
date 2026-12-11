import { defineConfig } from "@playwright/test";

// The app listens on PORT (3000 when it is not set). test.sh picks a free port and exports it.
const port = Number(process.env.PORT ?? 3000);

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  // One browser at a time: every test makes its own mailbox, but the app keeps its one-time link list in memory.
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    launchOptions: {
      // Point this at an installed Chromium or Chrome to skip `npx playwright install`. Unset, Playwright uses its own browser.
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    },
  },
  webServer: {
    // Build first (`npm run build`): this starts the production server and waits until it answers.
    command: "npm run start",
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
