// GET /pixelos/run/<version> - all of PixelOS in one file for PLAY and MAKE AN APP, instead of 28 downloads.
// Made once, at build time, from public/pixelos. The address holds the hash of what is inside: other clock software
// has another address, so a kept copy can never be old. (The page asks manifest.json which one it needs, every time.)
import { readPixelOS } from '@/lib/server/pixelos';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  const now = readPixelOS();
  // The manifest doesn't fit its files? Then there is no bundle, and the page loads the files one by one.
  return now.hash === now.version ? [{ version: now.version }] : [{ version: 'none' }];
}

export function GET() {
  const { version, files } = readPixelOS();
  return Response.json({ version, files });
}
