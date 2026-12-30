import { NextResponse } from 'next/server';
import { OPEN_STATES } from '@/lib/pixelClock/clock';
import { requirePaired, serverError } from '@/lib/server/clock';
import { getDb } from '@/lib/server/db';
import { TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// POST /api/clock/pair/unpair - lets the clock go. What is on the clock stays there.
export async function POST(request: Request) {
  const who = await requirePaired(request);
  if (who instanceof NextResponse) return who;
  const db = getDb();
  const { error } = await db.from(TABLES.clockDevices).update({ profile_id: null, paired_at: null }).eq('id', who.device.id).eq('profile_id', who.user.profileId);
  if (error) return serverError();
  await db.from(TABLES.clockJobs).update({ state: 'expired', updated_at: new Date().toISOString() })
    .eq('device_id', who.device.id).in('state', [...OPEN_STATES, 'needs_dad']);
  return NextResponse.json({ paired: false });
}
