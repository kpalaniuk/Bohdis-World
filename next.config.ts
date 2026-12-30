import type { NextConfig } from "next";

const KEEP = { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' };

const nextConfig: NextConfig = {
  // Kept by the browser for a year: the address of each of these changes when what is in it changes.
  headers: async () => [
    // Python for the browser, stored compressed (scripts/pixel-clock/make-python.mjs).
    { source: '/pixelos/python/:path*', headers: [KEEP, { key: 'Content-Encoding', value: 'br' }] },
    { source: '/pixelos/run/:version', headers: [KEEP] },
    { source: '/fonts/:path*', headers: [KEEP] },
  ],
  // Only for `npm run pixel-clock:fake-bridge -- --lan`: next dev on an iPad in the same Wi-Fi.
  ...(process.env.DEMO_HOST ? { allowedDevOrigins: [process.env.DEMO_HOST] } : {}),
};

export default nextConfig;
