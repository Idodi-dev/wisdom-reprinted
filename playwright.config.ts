import { defineConfig, devices } from '@playwright/test';

const port = 4399;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}/wisdom-reprinted/` },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Built from sample content, so editing real stories never breaks these tests.
    // --ignore-lock lets the tests run beside a preview that is already open.
    command: `npx astro build --outDir .test-dist && npx pagefind --site .test-dist && npx astro preview --outDir .test-dist --port ${port} --ignore-lock`,
    env: {
      CONTENT_DIR: 'tests/e2e/content',
      SCORES_FILE: 'tests/e2e/content/scores.json',
      // Nothing real answers here. tests/e2e/service.ts stands in for the community service.
      PUBLIC_COMMUNITY_URL: 'http://community.test',
      PUBLIC_COMMUNITY_KEY: 'test-key',
    },
    url: `http://localhost:${port}/wisdom-reprinted/`,
    timeout: 60_000,
  },
});
