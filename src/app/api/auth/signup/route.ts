import { NextResponse } from 'next/server';
import { createUserAccount } from '@/lib/server/accounts';
import { AUTH_MESSAGES } from '@/lib/authMessages';
import { cleanUsername, jsonError, readJson, validDisplayName, wantsRemember } from '@/lib/server/http';
import { constantTimeSecretEqual } from '@/lib/server/passwords';
import { createSession, setSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await readJson(request);
  const username = cleanUsername(body?.username);
  const password = body?.password;
  const requestedDisplayName = body?.displayName;
  const signupCode = process.env.SIGNUP_CODE;
  if (!username) return jsonError(AUTH_MESSAGES.usernameRules, 400);
  if (typeof password !== 'string' || password.length < 6 || password.length > 200) {
    return jsonError(AUTH_MESSAGES.passwordShort, 400);
  }
  if (requestedDisplayName !== undefined && !validDisplayName(requestedDisplayName)) {
    return jsonError(AUTH_MESSAGES.displayName, 400);
  }
  if (signupCode && (typeof body?.code !== 'string' || !constantTimeSecretEqual(body.code, signupCode))) {
    return jsonError(AUTH_MESSAGES.signupCode, 403);
  }

  const result = await createUserAccount(
    username,
    password,
    typeof requestedDisplayName === 'string' ? requestedDisplayName.trim() : username,
  );
  if (!result.account) return jsonError(result.usernameTaken ? AUTH_MESSAGES.usernameTaken : result.error, 400);
  const { user } = result.account;

  const remember = wantsRemember(body);
  const token = await createSession(user.id, remember);
  const response = NextResponse.json({ user }, { status: 201 });
  setSessionCookie(response, token, remember);
  return response;
}
