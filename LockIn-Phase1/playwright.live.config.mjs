import { defineConfig } from '@playwright/test';
process.loadEnvFile('.env.local');
export default defineConfig({
  testDir:'./tests',testMatch:['phase-two.live-browser.spec.mjs','phase-four.live-browser.spec.mjs'],outputDir:'test-results-live',workers:1,timeout:60000,reporter:'list',
  // Never record traces, videos or screenshots containing authenticated test-user information.
  use:{baseURL:'http://127.0.0.1:3001',channel:'msedge',headless:true,colorScheme:'dark',trace:'off',screenshot:'off',video:'off'},
  webServer:{command:'npm.cmd run start -- --hostname 127.0.0.1 --port 3001',url:'http://127.0.0.1:3001',reuseExistingServer:true},
});
