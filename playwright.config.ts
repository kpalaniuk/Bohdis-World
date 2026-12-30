import { defineConfig, devices } from '@playwright/test';

const external = process.env.BASE_URL;
// IPAD=1: WebKit with an iPad's screen and touch, the closest thing to iPad Safari here. It runs on `next dev`,
// because WebKit refuses the login cookie of a production build without https.
const ipad = Boolean(process.env.IPAD);

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: external || 'http://localhost:3230',
    ...devices[ipad ? 'iPad (gen 11)' : 'Desktop Chrome'],
    // Vercel previews behind protection: pass a bypass token if one is set.
    extraHTTPHeaders: process.env.VERCEL_BYPASS ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS } : undefined,
  },
  webServer: external ? undefined : {
    command: `node scripts/pixel-clock/fake-bridge.mjs ${ipad ? '' : '--built'} --fast --port 3230`,
    url: 'http://localhost:3230',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
