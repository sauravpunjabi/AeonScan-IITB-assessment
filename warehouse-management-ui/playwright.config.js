import { defineConfig, devices } from '@playwright/test'

// The evaluator starts the UI and the API before running `npm test`, so there is no webServer here.
export default defineConfig({
  testDir: './tests',
  // The tests share one database, so they run one at a time.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 5_000 },
  // The full JSON report (every test, not only failures) goes where PLAYWRIGHT_JSON_OUTPUT_FILE says.
  reporter: [['list'], ['json', { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_FILE || 'test-results/results.json' }]],
  use: {
    baseURL: process.env.UI_BASE_URL || process.env.BASE_URL || 'http://127.0.0.1:5173',
    trace: 'off', // a trace would record the passwords typed into the login form
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
