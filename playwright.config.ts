import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'line',
  use: {
    baseURL: 'http://127.0.0.1:5173/confere-flow/',
    browserName: 'chromium',
    headless: true,
    launchOptions: process.env.CI ? {} : { executablePath: '/usr/bin/chromium' },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run preview',
    env: {
      ...process.env,
      GITHUB_PAGES: 'true',
      VITE_SUPABASE_URL: 'https://auth.confereflow.test',
      VITE_SUPABASE_ANON_KEY: 'public-test-key',
    },
    url: 'http://127.0.0.1:5173/confere-flow/',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
