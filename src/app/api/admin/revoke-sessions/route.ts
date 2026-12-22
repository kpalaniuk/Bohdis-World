import { NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { TABLES } from '@/lib/server/tables';
import { isErrorResponse, jsonError, readJson, requireAdmin, requireUser } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Signs a user out on every device, including long "keep me signed in" sessions. */
export async function POST(request: Request) {
  const actor = await requireUser(request);
  if (isErrorResponse(actor)) return actor;
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const body = await readJson(request);
  if (typeof body?.targetUserId !== 'string' || body.targetUserId.length > 100) return jsonError('Invalid user id', 400);
  const db = getDb();
  const { data: target } = await db.from(TABLES.simpleUsers).select('id, role').eq('id', body.targetUserId).single();
  if (!target) return jsonError('User not found', 400);
  // Same rule as password resets: admins manage regular users; superusers manage anyone.
  if (actor.role !== 'superuser' && target.role !== 'user' && target.id !== actor.id) return jsonError('Forbidden', 403);
  const { data: removed, error } = await db.from(TABLES.sessions).delete().eq('user_id', target.id).select('id');
  if (error) return jsonError('Failed to sign out sessions', 400);
  return NextResponse.json({ success: true, revoked: Array.isArray(removed) ? removed.length : 0 });
}
