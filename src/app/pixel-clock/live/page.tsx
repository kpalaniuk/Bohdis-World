import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LiveCopy, type Release } from '@/components/pixelClock/LiveCopy';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';

export const dynamic = 'force-static';          // the copy changes only with a new version of the site

export default function LivePage() {
  const dir = join(process.cwd(), 'public/pixelos');
  const { files } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as { files: string[] };
  const at = join(dir, 'release.json');
  const release = existsSync(at) ? (JSON.parse(readFileSync(at, 'utf8')) as Release) : null;
  return (
    <>
      <PageTitle title="WHAT'S LIVE" sub={release ? 'The exact program that runs on your clock' : "Your clock's program"} />
      <LiveCopy release={release} readable={files} />
    </>
  );
}
