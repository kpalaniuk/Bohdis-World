import { NextResponse } from 'next/server';
import { cleanJob, JOB_KINDS, MAX_CLOCK_APPS, MAX_CODE, type JobKind } from '@/lib/pixelClock/clock';
import { bridgeOnline, callOne, findJob, manifestOf, passedCheck, readCapped, recentJobs, requirePaired, serverError, sha256, statusOf } from '@/lib/server/clock';
import { jsonError } from '@/lib/server/http';
import { RPC } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const NEEDS_CLOCK: readonly JobKind[] = ['set', 'open', 'say', 'install', 'remove'];

// POST /api/clock/jobs  Body: { kind, payload }  (not "pair": that has its own route)
export async function POST(request: Request) {
  const who = await requirePaired(request);
  if (who instanceof NextResponse) return who;
  const { user, device } = who;
  const body = await readCapped(request, MAX_CODE * 6 + 1000);
  if (body instanceof NextResponse) return body;
  const kind = JOB_KINDS.find((k) => k === body.kind);
  if (!kind) return jsonError('Invalid request', 400);
  const job = cleanJob(kind, body.payload);
  if ('error' in job) return jsonError(job.error, 400);

  if (!bridgeOnline(device) && !(await recentJobs(user.profileId, device.id)).some((j) => j.state === 'running')) return jsonError("The clock's helper is asleep. Ask Dad to wake up the Mac at home.", 409);
  if (NEEDS_CLOCK.includes(kind) && !statusOf(device)?.online) return jsonError('The clock is off or not on the Wi-Fi. Plug it in and try again.', 409);

  const codeHash = job.code === undefined ? null : sha256(job.code);
  if (kind === 'install') {
    const slug = job.payload.slug;
    if (!(await passedCheck(user.profileId, device.id, slug, codeHash))) return jsonError('Press CHECK IT first. Changed code must be checked again.', 409);
    const there = manifestOf(device)?.myApps ?? [];
    if (there.length >= MAX_CLOCK_APPS && !there.some((app) => app.slug === slug)) {
      return jsonError(`The clock has room for ${MAX_CLOCK_APPS} of your apps. Remove one first.`, 409);
    }
  }
  const row = await callOne<{ outcome: string; job_id: string }>(RPC.addClockJob, {
    p_device_id: device.id, p_profile_id: user.profileId, p_kind: kind, p_payload: job.payload, p_code_hash: codeHash,
  });
  if (!row) return serverError();
  if (row.outcome === 'not_paired') return jsonError('Pair your clock first.', 403);
  if (row.outcome === 'too_many') return jsonError('Whoa, that was fast! Wait a minute.', 429);
  if (row.outcome === 'busy') return jsonError('The clock is still busy with your last app. Wait until it is done.', 409);
  const saved = await findJob(row.job_id, user.profileId, device.id);
  return saved ? NextResponse.json({ job: saved }, { status: 201 }) : serverError();
}
