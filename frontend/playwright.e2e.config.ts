import { defineConfig, devices } from '@playwright/test';

if (!process.env.E2E_BASE_URL)
  throw new Error('Run npm run test:e2e to select the deployed environment');

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results/e2e',
  fullyParallel: false,
  grepInvert: process.env.E2E_ALLOW_REGISTRATION === '1' ? undefined : /@registration/,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  globalTimeout: 15 * 60_000,
  reporter: [
    ['list'],
    [
      'allure-playwright',
      {
        resultsDir: 'allure-results',
        detail: false,
        environmentInfo: {
          test_commit: process.env.E2E_SHA ?? 'unknown',
          branch: process.env.E2E_BRANCH ?? 'unknown',
          run: process.env.E2E_RUN_URL ?? 'local',
          environment: process.env.E2E_ENV ?? 'unknown',
          target: process.env.E2E_BASE_URL,
        },
      },
    ],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL,
    locale: 'en-US',
    timezoneId: 'Europe/Kyiv',
    trace: !process.env.CI && process.env.E2E_PRIVATE_TRACE === '1' ? 'retain-on-failure' : 'off',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile-chromium', grep: /@mobile/, use: { ...devices['Pixel 7'] } },
    { name: 'mobile-webkit', grep: /@mobile/, use: { ...devices['iPhone 13'] } },
  ],
});
