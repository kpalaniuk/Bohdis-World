import { NextResponse } from 'next/server';
import { findJob, requirePaired } from '@/lib/server/clock';
import { jsonError, validUuid } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// GET /api/clock/jobs/:id
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await requirePaired(request);
  if (who instanceof NextResponse) return who;
  const { id } = await params;
  const job = validUuid(id) ? await findJob(id, who.user.profileId, who.device.id) : null;
  return job ? NextResponse.json({ job }, { headers: { 'Cache-Control': 'no-store' } }) : jsonError('Not found', 404);
}
