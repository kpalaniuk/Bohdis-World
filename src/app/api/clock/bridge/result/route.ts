import { NextResponse } from 'next/server';
import { cleanResult } from '@/lib/pixelClock/clock';
import { readCapped, requireBridge, serverError } from '@/lib/server/clock';
import { getDb } from '@/lib/server/db';
import { jsonError, validUuid } from '@/lib/server/http';
import { TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const STATES = ['running', 'waiting', 'needs_dad', 'done', 'failed'];

// POST /api/clock/bridge/result  Body: { id, state, result }
export async function POST(request: Request) {
  const device = await requireBridge(request);
  if (device instanceof NextResponse) return device;
  const body = await readCapped(request, 30_000);
  if (body instanceof NextResponse) return body;
  const { id, state } = body;
  if (!validUuid(id) || typeof state !== 'string' || !STATES.includes(state)) return jsonError('Invalid request', 400);

  const db = getDb();
  const now = new Date().toISOString();
  await db.from(TABLES.clockDevices).update({ last_seen_at: now }).eq('id', device.id);
  let change = db.from(TABLES.clockJobs).update({ state, result: cleanResult(body.result), updated_at: now })
    .eq('id', id).eq('device_id', device.id).in('state', ['sent', 'running', 'waiting']);
  if (state === 'needs_dad') change = change.in('kind', ['check', 'install']);
  const { data, error } = await change.select('id');
  if (error) return serverError();
  if (data?.length) return NextResponse.json({ ok: true });
  // Said it twice (the first answer got lost)? Fine. Anything else: the job is over.
  const { data: rows } = await db.from(TABLES.clockJobs).select('state').eq('id', id).eq('device_id', device.id).limit(1);
  if (!rows?.length) return jsonError('Not found', 404);
  return rows[0].state === state ? NextResponse.json({ ok: true }) : jsonError('This job is over', 409);
}
