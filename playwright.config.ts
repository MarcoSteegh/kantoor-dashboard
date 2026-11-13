import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 2,
  globalSetup: './scripts/e2e-global-setup.cjs',
  use: {
    baseURL: 'http://localhost:5174/kantoor-dashboard/',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
  webServer: {
    command: 'node scripts/e2e-server.cjs',
    url: 'http://localhost:5174/kantoor-dashboard/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
