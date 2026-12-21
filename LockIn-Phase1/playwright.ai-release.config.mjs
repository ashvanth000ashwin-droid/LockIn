import { defineConfig } from '@playwright/test';
process.loadEnvFile('.env.local');
export default defineConfig({
  testDir:'./tests',
  testMatch:'coach.release.spec.mjs',
  outputDir:'test-results-live/ai-release',
  workers:1,
  timeout:90000,
  reporter:'list',
  use:{
    baseURL:'http://127.0.0.1:3004',channel:'msedge',headless:true,
    viewport:{width:360,height:850},colorScheme:'dark',trace:'off',screenshot:'off',video:'off',
  },
  webServer:{
    command:'npm.cmd run start -- --hostname 127.0.0.1 --port 3004',
    url:'http://127.0.0.1:3004',reuseExistingServer:false,
  },
});
