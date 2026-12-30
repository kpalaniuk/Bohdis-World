import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { bridgeOnline, callOne, findDevice, serverError, statusOf } from '@/lib/server/clock';
import { isErrorResponse, jsonError, requireUser } from '@/lib/server/http';
import { hashPassword } from '@/lib/server/passwords';
import { RPC } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const SAY: Record<string, [string, number]> = {
  no_clock: ["There is no clock to pair yet. Dad has to start the clock's helper first.", 409],
  already_yours: ['This clock is already yours!', 409],
  taken: ['This clock belongs to another player.', 409],
  too_many: ['That was a lot of codes. Wait an hour, then try again.', 429],
};

// POST /api/clock/pair/start - a new 6-digit code appears on the real clock. Never in the answer.
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const device = await findDevice(user.profileId);
  if (!device) return jsonError(...SAY.no_clock);
  if (!device.profile_id) {
    if (!bridgeOnline(device)) return jsonError("The clock's helper is asleep. Ask Dad to wake up the Mac at home.", 409);
    if (!statusOf(device)?.online) return jsonError('The clock is off. Plug it in, wait a minute and try again.', 409);
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const row = await callOne<{ outcome: string; expires_at: string | null }>(RPC.startClockPair, {
    p_device_id: device.id, p_profile_id: user.profileId, p_code: code, p_code_hash: await hashPassword(code),
  });
  if (!row) return serverError();
  if (row.outcome !== 'ok') return jsonError(...(SAY[row.outcome] ?? SAY.no_clock));
  return NextResponse.json({ ok: true, expiresAt: row.expires_at });
}
