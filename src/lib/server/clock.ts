import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  cleanManifest, cleanResult, cleanStatus, type ClockJob, type ClockManifest, type ClockStatus, type JobState,
} from '@/lib/pixelClock/clock';
import { getDb } from './db';
import { isErrorResponse, jsonError, requireUser } from './http';
import { constantTimeSecretEqual } from './passwords';
import type { SessionUser } from './session';
import { RPC, TABLES } from './tables';

export const DAD_CODE_KEY = 'pixel_clock_dad_code_hash';
/** The bridge asks at least every 15 seconds. */
const BRIDGE_QUIET_MS = 60_000;
const ACTIVE_MS = 2 * 60_000;
export const ACTIVE_COLUMNS = 'id, profile_id, status, manifest, last_seen_at, active_at';

export interface Device {
  id: string;
  profile_id: string | null;
  status: unknown;
  manifest: unknown;
  last_seen_at: string | null;
  active_at: string | null;
}

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const age = (iso: string | null | undefined) => (iso ? Date.now() - new Date(iso).getTime() : Infinity);
export const isActive = (device: Pick<Device, 'active_at'>) => age(device.active_at) < ACTIVE_MS;
export const bridgeOnline = (device: Pick<Device, 'last_seen_at'>) => age(device.last_seen_at) < BRIDGE_QUIET_MS;
export const statusOf = (device: Device): ClockStatus | null => cleanStatus(device.status);
export const manifestOf = (device: Device): ClockManifest | null => cleanManifest(device.manifest);

/** A database function that answers one row. Errors are logged without any values. */
export async function callOne<T>(name: string, parameters: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await getDb().rpc(name, parameters);
  if (error) {
    console.error('[clock]', name, error.code);
    return null;
  }
  return ((Array.isArray(data) ? data[0] : data) as T | undefined) ?? null;
}

export const serverError = () => jsonError('Something went wrong. Try again.', 500);

/** JSON object body, at most `max` characters. */
export async function readCapped(request: Request, max: number): Promise<Record<string, unknown> | NextResponse> {
  if (Number(request.headers.get('content-length') ?? 0) > max * 4) return jsonError('Too big', 413);
  const text = await request.text().catch(() => '');
  if (text.length > max) return jsonError('Too big', 413);
  try {
    const value: unknown = JSON.parse(text);
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* not JSON */ }
  return jsonError('Invalid request', 400);
}

/** The family has one clock: the paired one for this account, else the first one there is. */
export async function findDevice(profileId: string): Promise<Device | null> {
  const db = getDb();
  const mine = await db.from(TABLES.clockDevices).select(ACTIVE_COLUMNS).eq('profile_id', profileId).limit(1);
  if (mine.data?.[0]) return mine.data[0] as Device;
  const any = await db.from(TABLES.clockDevices).select(ACTIVE_COLUMNS).order('created_at').limit(1);
  return (any.data?.[0] as Device | undefined) ?? null;
}

/** Everything that touches the real clock: signed in AND this account is paired. */
export async function requirePaired(request: Request): Promise<{ user: SessionUser; device: Device } | NextResponse> {
  const user = await requireUser(request);
  if (isErrorResponse(user)) return user;
  const device = await findDevice(user.profileId);
  if (!device || device.profile_id !== user.profileId) return jsonError('Pair your clock first.', 403);
  return { user, device };
}

/** The bridge program: Authorization: Bearer <device token>. Only the token's SHA-256 is stored. */
export async function requireBridge(request: Request): Promise<Device | NextResponse> {
  const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_\-+/=]{32,128})$/)?.[1];
  if (!token) return jsonError('Unauthorized', 401);
  const hash = sha256(token);
  const { data } = await getDb().from(TABLES.clockDevices).select(`${ACTIVE_COLUMNS}, token_hash`).eq('token_hash', hash).limit(1);
  const device = data?.[0] as (Device & { token_hash: string }) | undefined;
  if (!device || !constantTimeSecretEqual(device.token_hash, hash)) return jsonError('Unauthorized', 401);
  return device;
}

export const JOB_COLUMNS = 'id, kind, state, code_hash, result, created_at, updated_at, slug:payload->>slug';
interface JobRow {
  id: string; kind: ClockJob['kind']; state: JobState; code_hash: string | null; result: unknown; created_at: string; updated_at: string; slug: string | null;
}

/** A job for the page: never its code. */
export const shapeJob = (row: JobRow): ClockJob => ({
  id: row.id, kind: row.kind, state: row.state, slug: row.slug ?? null, codeHash: row.code_hash,
  result: row.result ? cleanResult(row.result) : null, createdAt: row.created_at, updatedAt: row.updated_at,
});

export async function findJob(id: string, profileId: string, deviceId: string): Promise<ClockJob | null> {
  const { data } = await getDb().from(TABLES.clockJobs).select(JOB_COLUMNS)
    .eq('id', id).eq('profile_id', profileId).eq('device_id', deviceId).neq('kind', 'pair').limit(1);
  return data?.[0] ? shapeJob(data[0] as unknown as JobRow) : null;
}

/** Did the newest check of exactly this code pass? (The bridge checks it all again before an install.) */
export async function passedCheck(profileId: string, deviceId: string, slug: unknown, codeHash: string | null): Promise<boolean> {
  if (!codeHash) return false;
  const { data } = await getDb().from(TABLES.clockJobs).select(JOB_COLUMNS)
    .eq('profile_id', profileId).eq('device_id', deviceId).eq('kind', 'check').eq('code_hash', codeHash).neq('state', 'expired')
    .order('created_at', { ascending: false }).limit(40);
  const check = ((data ?? []) as unknown as JobRow[]).find((row) => row.slug === slug);
  return check?.state === 'done' || check?.state === 'needs_dad';
}

/** The newest pair code could not be shown (alarm rings, clock just went off): say why. */
export async function pairError(profileId: string, deviceId: string): Promise<string | null> {
  const { data } = await getDb().from(TABLES.clockJobs).select('state, result, created_at')
    .eq('profile_id', profileId).eq('device_id', deviceId).eq('kind', 'pair').order('created_at', { ascending: false }).limit(1);
  const job = data?.[0];
  return job?.state === 'failed' && age(job.created_at) < ACTIVE_MS ? cleanResult(job.result).message || "The clock couldn't show the number." : null;
}

export async function recentJobs(profileId: string, deviceId: string): Promise<ClockJob[]> {
  await getDb().rpc(RPC.expireClockJobs, { p_device_id: deviceId });
  const { data } = await getDb().from(TABLES.clockJobs).select(JOB_COLUMNS)
    .eq('profile_id', profileId).eq('device_id', deviceId).neq('kind', 'pair').order('created_at', { ascending: false }).limit(40);
  return ((data ?? []) as unknown as JobRow[]).map(shapeJob);
}
