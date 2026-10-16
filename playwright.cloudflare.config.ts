import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'line',
  use: {
    baseURL: 'http://127.0.0.1:5173/app/confereflow/',
    browserName: 'chromium',
    headless: true,
    launchOptions: process.env.CI ? {} : { executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium' },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build:cloudflare && node tests/support/serve-cloudflare.mjs',
    url: 'http://127.0.0.1:5173/app/confereflow/',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
