import { NextResponse } from 'next/server';
import { sanitizeBuildDone } from '@/lib/pixelClock/book';
import { sanitizeXp } from '@/lib/pixelClock/missions';
import { getDb } from '@/lib/server/db';
import { isErrorResponse, jsonError, readJson, requireUser } from '@/lib/server/http';
import { TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_APP_CODE = 30_000;

interface PixelClockRow {
  build_done: string[] | null;
  xp: unknown;
  my_app_code: string | null;
  updated_at: string | null;
}

function shape(row: PixelClockRow | null) {
  return {
    buildDone: sanitizeBuildDone(row?.build_done ?? []),
    xp: sanitizeXp(row?.xp ?? {}),
    myAppCode: typeof row?.my_app_code === 'string' ? row.my_app_code : null,
    updatedAt: row?.updated_at ?? null,
  };
}

/** The signed-in player's Pixel Clock progress (always their own row: the profile comes from the session). */
export async function GET(request: Request) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const { data, error } = await getDb().from(TABLES.pixelClock)
    .select('build_done, xp, my_app_code, updated_at')
    .eq('profile_id', user.profileId)
    .single();
  if (error && error.code !== 'PGRST116') return jsonError('Failed to load Pixel Clock progress', 400);
  return NextResponse.json(shape((data as PixelClockRow | null) ?? null));
}

/** Saves any of buildDone / xp / myAppCode. Unknown fields are ignored; values are cleaned. */
export async function PUT(request: Request) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const body = await readJson(request);
  if (!body) return jsonError('Invalid request', 400);
  const update: Record<string, unknown> = {};
  if ('buildDone' in body) {
    if (!Array.isArray(body.buildDone) || body.buildDone.length > 200) return jsonError('Invalid checklist', 400);
    update.build_done = sanitizeBuildDone(body.buildDone);
  }
  if ('xp' in body) update.xp = sanitizeXp(body.xp);
  if ('myAppCode' in body) {
    if (body.myAppCode !== null && (typeof body.myAppCode !== 'string' || body.myAppCode.length > MAX_APP_CODE)) {
      return jsonError('Your app is too long to save (30,000 characters max).', 400);
    }
    update.my_app_code = body.myAppCode;
  }
  if (Object.keys(update).length === 0) return jsonError('Nothing to save', 400);
  update.updated_at = new Date().toISOString();

  const db = getDb();
  const { data: existing } = await db.from(TABLES.pixelClock).select('profile_id').eq('profile_id', user.profileId).single();
  const { data, error } = existing
    ? await db.from(TABLES.pixelClock).update(update).eq('profile_id', user.profileId)
      .select('build_done, xp, my_app_code, updated_at').single()
    : await db.from(TABLES.pixelClock).insert({ profile_id: user.profileId, build_done: [], xp: {}, my_app_code: null, ...update })
      .select('build_done, xp, my_app_code, updated_at').single();
  if (error || !data) return jsonError('Failed to save Pixel Clock progress', 400);
  return NextResponse.json(shape(data as PixelClockRow));
}
