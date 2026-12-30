import { NextResponse } from 'next/server';
import { callOne, DAD_CODE_KEY, findJob, readCapped, requirePaired, serverError, sha256 } from '@/lib/server/clock';
import { getDb } from '@/lib/server/db';
import { jsonError, validUuid } from '@/lib/server/http';
import { verifyPassword } from '@/lib/server/passwords';
import { RPC, TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const LOCKED = 'Too many tries. The pad is locked for 15 minutes.';

// POST /api/clock/jobs/:id/approve  Body: { code }  DAD'S CODE, for exactly this job and this code.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await requirePaired(request);
  if (who instanceof NextResponse) return who;
  const { user, device } = who;
  const { id } = await params;
  const body = await readCapped(request, 200);
  if (body instanceof NextResponse) return body;
  if (typeof body.code !== 'string' || !/^\d{4,12}$/.test(body.code)) return jsonError("Dad's code is 4 to 12 numbers.", 400);

  const job = validUuid(id) ? await findJob(id, user.profileId, device.id) : null;
  if (!job) return jsonError('Not found', 404);
  if (job.kind !== 'install' || job.state !== 'needs_dad' || !job.codeHash) return jsonError("This app isn't waiting for Dad's code.", 409);

  const db = getDb();
  const { data: secret } = await db.from(TABLES.appSecrets).select('value').eq('key', DAD_CODE_KEY).limit(1);
  if (!secret?.[0]?.value) return jsonError("Dad has not made his code yet. He does that on his Mac.", 409);

  const attempt = await callOne<{ allowed: boolean; tries: number }>(RPC.registerClockDadTry, { p_device_id: device.id });
  if (!attempt) return serverError();
  if (!attempt.allowed) return jsonError(LOCKED, 429);
  if (!(await verifyPassword(body.code, secret[0].value)).ok) {
    const left = 5 - attempt.tries;
    return left > 0 ? jsonError(`That's not Dad's code. (${left} ${left === 1 ? 'try' : 'tries'} left)`, 401) : jsonError(LOCKED, 429);
  }
  await db.from(TABLES.clockDevices).update({ dad_tries: 0, dad_locked_until: null, active_at: new Date().toISOString() }).eq('id', device.id);

  // The code inside the job must still be the code that was checked.
  const { data: rows } = await db.from(TABLES.clockJobs).select('payload').eq('id', job.id).limit(1);
  const code = (rows?.[0]?.payload as { code?: unknown } | undefined)?.code;
  if (typeof code !== 'string' || sha256(code) !== job.codeHash) return jsonError('This code changed. Check it again.', 409);
  const { data, error } = await db.from(TABLES.clockJobs)
    .update({ state: 'queued', dad_approved_hash: job.codeHash, updated_at: new Date().toISOString() })
    .eq('id', job.id).eq('state', 'needs_dad').eq('code_hash', job.codeHash).select('id');
  if (error) return serverError();
  if (!data?.length) return jsonError("This app isn't waiting for Dad's code.", 409);
  return NextResponse.json({ job: await findJob(job.id, user.profileId, device.id) });
}
