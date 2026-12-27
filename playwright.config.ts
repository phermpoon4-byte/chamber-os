import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
const baseURL = 'http://127.0.0.1:3100';
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 30000,
  use: {
    baseURL,
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH ??
        (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev:all',
    url: baseURL,
    env: { UI_PORT: '3100', TWIN_PORT: '8788' },
    reuseExistingServer: false,
  },
});
