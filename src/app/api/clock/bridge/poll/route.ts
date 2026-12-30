import { NextResponse } from 'next/server';
import { cleanManifest, cleanStatus } from '@/lib/pixelClock/clock';
import { isActive, readCapped, requireBridge, serverError, sha256 } from '@/lib/server/clock';
import { getDb } from '@/lib/server/db';
import { RPC, TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
interface Claimed { job_id: string; job_kind: string; job_payload: Record<string, unknown>; job_code_hash: string | null; job_dad_hash: string | null }

// POST /api/clock/bridge/poll  Body: { status, manifest? }  Answer: { jobs, next }
export async function POST(request: Request) {
  const device = await requireBridge(request);
  if (device instanceof NextResponse) return device;
  const body = await readCapped(request, 100_000);
  if (body instanceof NextResponse) return body;

  const now = new Date().toISOString();
  const update: Record<string, unknown> = { last_seen_at: now };
  const status = cleanStatus(body.status);
  if (status) Object.assign(update, { status, status_at: now });
  const manifest = body.manifest ? cleanManifest(body.manifest) : null;
  if (manifest) Object.assign(update, { manifest });
  const db = getDb();
  const { error } = await db.from(TABLES.clockDevices).update(update).eq('id', device.id);
  if (error) return serverError();

  const { data, error: claimError } = await db.rpc(RPC.claimClockJobs, { p_device_id: device.id });
  if (claimError) {
    console.error('[clock] claim', claimError.code);
    return serverError();
  }
  const claimed = (data ?? []) as Claimed[];
  // Code that isn't the code we were asked about never leaves the site.
  const same = (job: Claimed) => job.job_kind === 'pair' || (typeof job.job_payload.code === 'string' ? sha256(job.job_payload.code) : null) === job.job_code_hash;
  const changed = claimed.filter((job) => !same(job)).map((job) => job.job_id);
  if (changed.length) {
    await db.from(TABLES.clockJobs).update({ state: 'failed', result: { message: 'This code changed. Check it again.', checks: [] }, updated_at: now }).in('id', changed);
  }
  const jobs = claimed.filter(same).map((job) => ({
    id: job.job_id, kind: job.job_kind, payload: job.job_payload,
    dadApproved: job.job_code_hash !== null && job.job_dad_hash === job.job_code_hash,
  }));
  return NextResponse.json({ jobs, next: jobs.length || isActive(device) ? 2 : 15 });
}
