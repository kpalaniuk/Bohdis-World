import { defineConfig, devices } from '@playwright/test';

const external = process.env.BASE_URL;

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: external || 'http://localhost:3210',
    ...devices['Desktop Chrome'],
    // Vercel previews behind protection: pass a bypass token if one is set.
    extraHTTPHeaders: process.env.VERCEL_BYPASS ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS } : undefined,
  },
  webServer: external ? undefined : {
    command: 'npx next start -p 3210',
    url: 'http://localhost:3210',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
