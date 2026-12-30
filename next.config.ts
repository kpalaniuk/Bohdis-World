import type { NextConfig } from "next";
import { gameShelfHeaders } from './src/lib/gamesShelf/headers.mjs';

const nextConfig: NextConfig = {
  async headers() {
    return gameShelfHeaders({
      vercel: Boolean(process.env.VERCEL),
      vercelUrl: process.env.VERCEL_URL,
      vercelBranchUrl: process.env.VERCEL_BRANCH_URL,
    });
  },
};

export default nextConfig;
