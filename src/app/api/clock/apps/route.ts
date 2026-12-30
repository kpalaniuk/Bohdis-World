import { NextResponse } from 'next/server';
import { sha256 } from '@/lib/server/clock';
import { getDb } from '@/lib/server/db';
import { isErrorResponse, jsonError, requireUser } from '@/lib/server/http';
import { TABLES } from '@/lib/server/tables';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// GET /api/clock/apps - his saved apps, without the code. Signed in is enough: this never touches the clock.
export async function GET(request: Request) {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const { data, error } = await getDb().from(TABLES.clockApps).select('slug, title, code, updated_at').eq('profile_id', user.profileId).order('created_at');
  if (error) return jsonError("Couldn't load your apps.", 500);
  return NextResponse.json({
    apps: data.map((app) => ({ slug: app.slug, title: app.title, codeHash: sha256(app.code), updatedAt: app.updated_at })),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
