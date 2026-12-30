import { NextResponse } from 'next/server';
import { callOne, readCapped, serverError } from '@/lib/server/clock';
import { getDb } from '@/lib/server/db';
import { isErrorResponse, jsonError, requireUser } from '@/lib/server/http';
import { verifyPassword } from '@/lib/server/passwords';
import { RPC, TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const OLD_CODE = 'That code is too old. Get a new one.';

// POST /api/clock/pair/confirm  Body: { code: "123456" }
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const body = await readCapped(request, 200);
  if (body instanceof NextResponse) return body;
  if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) return jsonError('Type all 6 numbers.', 400);

  const row = await callOne<{ outcome: string; device_id: string; code_hash: string; tries: number }>(RPC.registerClockPairTry, { p_profile_id: user.profileId });
  if (!row) return serverError();
  if (row.outcome === 'too_many') return jsonError('Too many tries. Get a new code.', 429);
  if (row.outcome !== 'ok') return jsonError(OLD_CODE, 409);
  if (!(await verifyPassword(body.code, row.code_hash)).ok) {
    const left = 5 - row.tries;
    return left > 0 ? jsonError(`Not that one. Look at the clock and try again. (${left} left)`, 401) : jsonError('Too many tries. Get a new code.', 429);
  }
  // One UPDATE: the code works once, and only while the clock is still free.
  const now = new Date().toISOString();
  const { data, error } = await getDb().from(TABLES.clockDevices)
    .update({ profile_id: user.profileId, paired_at: now, active_at: now, pair_code_hash: null, pair_profile_id: null, pair_expires_at: null })
    .eq('id', row.device_id).eq('pair_code_hash', row.code_hash).is('profile_id', null).select('id');
  if (error) return serverError();
  return data?.length ? NextResponse.json({ paired: true }) : jsonError(OLD_CODE, 409);
}
