import { NextResponse } from 'next/server';
import type { ClockView } from '@/lib/pixelClock/clock';
import { bridgeOnline, findDevice, manifestOf, pairError, recentJobs, sha256, statusOf } from '@/lib/server/clock';
import { getDb } from '@/lib/server/db';
import { isErrorResponse, requireUser } from '@/lib/server/http';
import { TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// GET /api/clock - everything the dashboard shows. ?idle=1 = nobody touched the page for a while.
export async function GET(request: Request) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const db = getDb();
  const [device, { data: apps }] = await Promise.all([
    findDevice(user.profileId),
    db.from(TABLES.clockApps).select('slug, title, code, updated_at').eq('profile_id', user.profileId).order('created_at'),
  ]);
  const paired = Boolean(device && device.profile_id === user.profileId);
  const online = Boolean(device && bridgeOnline(device));
  const view: ClockView = {
    paired,
    canPair: Boolean(device && !device.profile_id),
    takenByOther: Boolean(device?.profile_id && !paired),
    bridgeOnline: online,
    pairError: device && !device.profile_id ? await pairError(user.profileId, device.id) : null,
    lastSeenAt: null, status: null, manifest: null, apps: [], jobs: [],
  };
  if (device && paired) {
    // Somebody is looking: the bridge asks more often. (Written at most every 30 seconds.)
    const looking = !new URL(request.url).searchParams.has('idle') && Date.now() - new Date(device.active_at ?? 0).getTime() > 30_000;
    const [jobs] = await Promise.all([
      recentJobs(user.profileId, device.id),
      looking ? db.from(TABLES.clockDevices).update({ active_at: new Date().toISOString() }).eq('id', device.id) : null,
    ]);
    Object.assign(view, {
      // Busy with a long check? The bridge may ask for jobs a little later.
      bridgeOnline: online || jobs.some((job) => job.state === 'running' && Date.now() - new Date(job.updatedAt).getTime() < 5 * 60_000),
      lastSeenAt: device.last_seen_at,
      status: statusOf(device),
      manifest: manifestOf(device),
      apps: (apps ?? []).map((app) => ({ slug: app.slug, title: app.title, codeHash: sha256(app.code), updatedAt: app.updated_at })),
      jobs,
    } satisfies Partial<ClockView>);
  }
  return NextResponse.json(view, { headers: { 'Cache-Control': 'no-store' } });
}
