import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only for `npm run pixel-clock:fake-bridge -- --lan`: next dev on an iPad in the same Wi-Fi.
  ...(process.env.DEMO_HOST ? { allowedDevOrigins: [process.env.DEMO_HOST] } : {}),
};

export default nextConfig;
