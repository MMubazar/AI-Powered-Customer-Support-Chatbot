import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end configuration.
 *
 * The suite runs against an already-running API and console rather than starting
 * them itself. Booting them here would mean this config owning database seeding,
 * port allocation and the API's environment — and the same setup already exists in
 * two places that do it better: `npm run dev` locally, and the CI workflow.
 *
 * See e2e/README.md for the environment the suite needs and why.
 */

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

const viewport = { width: 1600, height: 1000 };

const launchOptions = {
  // CI installs its own browser. Locally, point at an installed Chrome with
  // E2E_CHROME rather than downloading another copy.
  ...(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
};

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  // Fixtures are shared (one seeded workspace) and several specs act on the same
  // conversations, so parallel workers would race on server-side state.
  workers: 1,
  fullyParallel: false,
  // A flake that passes on retry locally is still a flake; in CI a retry is worth
  // it because the alternative is a red build on a slow runner.
  retries: process.env.CI ? 2 : 0,
  timeout: 45_000,
  expect: { timeout: 12_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],

  use: {
    baseURL,
    // Streaming and socket events are the point of several specs, so generous.
    actionTimeout: 15_000,
    navigationTimeout: 25_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport, launchOptions },
    },
  ],
});
