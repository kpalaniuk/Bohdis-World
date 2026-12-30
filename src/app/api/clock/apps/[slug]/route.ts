import { NextResponse } from 'next/server';
import { MAX_CODE, MAX_SAVED_APPS, validSlug } from '@/lib/pixelClock/clock';
import { callOne, readCapped, serverError } from '@/lib/server/clock';
import { readApp, shapeApp, type AppRow } from '@/lib/server/clockApps';
import { getDb } from '@/lib/server/db';
import { isErrorResponse, jsonError, requireUser } from '@/lib/server/http';
import { RPC, TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string }> };

// GET /api/clock/apps/:slug - one app with its code and versions
export async function GET(request: Request, { params }: Context) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const { slug } = await params;
  if (!validSlug(slug)) return jsonError('Not found', 404);
  const { data, error } = await getDb().from(TABLES.clockApps).select('slug, title, code, versions, updated_at')
    .eq('profile_id', user.profileId).eq('slug', slug).limit(1);
  if (error) return serverError();
  return data[0] ? NextResponse.json({ app: shapeApp(data[0] as AppRow) }, { headers: { 'Cache-Control': 'no-store' } }) : jsonError('Not found', 404);
}

// PUT /api/clock/apps/:slug  Body: { title, code, keep? }  keep = also a version to go back to
export async function PUT(request: Request, { params }: Context) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const body = await readCapped(request, MAX_CODE * 6 + 1000);
  if (body instanceof NextResponse) return body;
  const app = readApp((await params).slug, body);
  if (!app) return jsonError("Can't save this: check the name, and that the code isn't empty or too long.", 400);
  const row = await callOne<{ outcome: string; app: AppRow }>(RPC.saveClockApp, { p_profile_id: user.profileId, ...app });
  if (!row) return serverError();
  if (row.outcome !== 'ok') return jsonError(`You have ${MAX_SAVED_APPS} apps. Delete one first.`, 409);
  return NextResponse.json({ app: shapeApp(row.app) });
}

// DELETE /api/clock/apps/:slug - only the saved copy here. REMOVE FROM CLOCK is a job.
export async function DELETE(request: Request, { params }: Context) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const { slug } = await params;
  if (!validSlug(slug)) return jsonError('Not found', 404);
  const { error } = await getDb().from(TABLES.clockApps).delete().eq('profile_id', user.profileId).eq('slug', slug);
  return error ? serverError() : NextResponse.json({ ok: true });
}
