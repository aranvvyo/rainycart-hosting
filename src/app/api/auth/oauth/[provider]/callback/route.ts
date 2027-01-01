import { NextRequest, NextResponse } from 'next/server';
import { createSessionRecord, resolveSessionUser, sessionCookieOptions, SESSION_COOKIE } from '@/lib/auth';
import { audit, fail, getClientIp, rateLimit, tooMany } from '@/lib/http';
import { recordLoginEvent } from '@/lib/admin-team';
import { enqueueEmail } from '@/lib/email-queue';
import { newLoginEmail, welcomeEmail } from '@/lib/email-templates';
import {
  consumeOAuthState,
  exchangeOAuthCode,
  fetchOAuthProfile,
  isOAuthProvider,
  linkOAuthIdentity,
  OAUTH_STATE_COOKIE,
  oauthConfig,
  resolveOAuthSignIn,
  safeNextPath,
  stateMatches,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/** Handles the provider redirect. Only short error codes go back to the browser. */
export async function GET(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) return fail('Unknown sign-in provider.', 404);

  const ip = getClientIp(request);
  const limited = await rateLimit(`oauth-callback:${ip}`, 30, 15 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const base = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, '');
  const url = new URL(request.url);

  const finish = (path: string, clearState = true) => {
    const response = NextResponse.redirect(`${base}${path}`, 303);
    if (clearState) {
      response.cookies.set(OAUTH_STATE_COOKIE, '', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/api/auth/oauth',
        maxAge: 0,
      });
    }
    return response;
  };
  const failSignIn = (code: string) => finish(`/login?oauthError=${encodeURIComponent(code)}`);
  const failLink = (code: string) => finish(`/dashboard/account?oauthError=${encodeURIComponent(code)}`);

  if (url.searchParams.get('error')) return failSignIn('cancelled');

  const state = url.searchParams.get('state') ?? '';
  const cookieState = request.cookies.get(OAUTH_STATE_COOKIE)?.value ?? null;
  if (!state || !stateMatches(state, cookieState)) return failSignIn('state');

  const consumed = await consumeOAuthState(state, provider);
  if (!consumed) return failSignIn('state');

  const isLink = Boolean(consumed.linkUserId);
  const config = oauthConfig(provider, base);
  if (!config.configured) return isLink ? failLink('unavailable') : failSignIn('unavailable');

  const code = url.searchParams.get('code') ?? '';
  if (!code || code.length > 500) return isLink ? failLink('failed') : failSignIn('failed');

  const token = await exchangeOAuthCode(config, { code, codeVerifier: consumed.codeVerifier });
  if (!token.ok) return isLink ? failLink('failed') : failSignIn('failed');

  const profile = await fetchOAuthProfile(config, token.accessToken);
  if (!profile) return isLink ? failLink('failed') : failSignIn('failed');

  if (isLink) {
    const current = await resolveSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
    if (!current || current.id !== consumed.linkUserId) return failLink('state');
    const linked = await linkOAuthIdentity(current.id, provider, profile);
    if (!linked.ok) return failLink(linked.reason === 'unverified_email' ? 'unverified' : linked.reason);
    await audit({ userId: current.id, action: `auth.oauth_linked`, entity: 'User', entityId: current.id, metadata: { provider }, ip });
    return finish(`/dashboard/account?linked=${provider}`);
  }

  const resolved = await resolveOAuthSignIn(provider, profile);
  if (!resolved.ok) return failSignIn(resolved.reason === 'unverified_email' ? 'unverified' : resolved.reason);

  const userAgent = request.headers.get('user-agent');
  const session = await createSessionRecord(resolved.userId, { ip, userAgent });
  const next = safeNextPath(consumed.next);
  const target = next && !next.startsWith('/admin') && !next.startsWith('/staff') ? next : '/dashboard';
  const response = finish(target);
  response.cookies.set(SESSION_COOKIE, session.token, sessionCookieOptions(true, session.expiresAt));

  const email = profile.email as string;
  await recordLoginEvent({
    userId: resolved.userId,
    email,
    actor: 'CUSTOMER',
    success: true,
    reason: `oauth_${provider}`,
    ip,
    userAgent,
  });
  await audit({
    userId: resolved.userId,
    action: `auth.oauth_${provider}`,
    entity: 'User',
    entityId: resolved.userId,
    metadata: { isNew: resolved.isNew },
    ip,
  });
  if (resolved.isNew) {
    await enqueueEmail({ to: email, content: welcomeEmail(profile.name || 'there'), idempotencyKey: `welcome:${resolved.userId}` });
  } else {
    await enqueueEmail({ to: email, content: newLoginEmail({ ip, time: new Date() }), idempotencyKey: `login:${resolved.userId}:${Date.now()}` });
  }
  return response;
}
