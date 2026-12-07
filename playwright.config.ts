import { defineConfig } from '@playwright/test';
import { env } from './config/environments';

/** All tests run against the live Restful Booker API: https://restful-booker.herokuapp.com */
export default defineConfig({
  testDir: './tests',
  timeout: env.testTimeoutMs,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: env.workers,
  outputDir: 'reports/test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/html', open: 'never' }],
    ['junit', { outputFile: 'reports/junit/results.xml' }],
    ['json', { outputFile: 'reports/json/results.json' }],
  ],
  use: {
    baseURL: env.baseURL,
    // API-only project: no browser is used, so `npx playwright install` is not needed.
  },
  projects: [{ name: env.name }],
});
