import { NextResponse } from 'next/server';
import { readJson } from '@/lib/server/http';
import { clearSessionCookie, deleteAllSessions, deleteSession, getSessionUser } from '@/lib/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Signs out this device. With {"everywhere": true}, signs out every device for this account. */
export async function POST(request: Request) {
  const body = await readJson(request);
  if (body?.everywhere === true) {
    const user = await getSessionUser(request);
    if (user) await deleteAllSessions(user.id);
  }
  await deleteSession(request);
  const response = NextResponse.json({ success: true });
  clearSessionCookie(response);
  return response;
}
