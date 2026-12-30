import type { NextConfig } from "next";
import { gameShelfHeaders } from './src/lib/gamesShelf/headers.mjs';

const nextConfig: NextConfig = {
  async headers() {
    return gameShelfHeaders();
  },
  // Only for `npm run pixel-clock:fake-bridge -- --lan`: next dev on an iPad in the same Wi-Fi.
  ...(process.env.DEMO_HOST ? { allowedDevOrigins: [process.env.DEMO_HOST] } : {}),
};

export default nextConfig;
