import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: ['phase-two.browser.spec.mjs','phase-four.browser.spec.mjs','coach.browser.spec.mjs'], workers: 1,
  timeout: 60000, reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3002', channel: 'msedge', headless: true, colorScheme: 'dark', viewport: { width: 1440, height: 1000 } },
  webServer: { command: 'node scripts/preview.mjs', env: { PORT: '3002' }, url: 'http://127.0.0.1:3002', reuseExistingServer: false },
});
