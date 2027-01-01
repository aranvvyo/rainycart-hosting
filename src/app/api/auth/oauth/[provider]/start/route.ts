import { NextRequest, NextResponse } from 'next/server';
import { resolveSessionUser, SESSION_COOKIE } from '@/lib/auth';
import { fail, getClientIp, rateLimit, tooMany } from '@/lib/http';
import {
  buildAuthorizeUrl,
  createOAuthState,
  isOAuthProvider,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_TTL_MS,
  oauthConfig,
  safeNextPath,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/** Starts Google or Discord sign-in (or account linking when mode=link and the user is signed in). */
export async function GET(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) return fail('Unknown sign-in provider.', 404);

  const ip = getClientIp(request);
  const limited = await rateLimit(`oauth-start:${ip}`, 20, 15 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const base = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, '');
  const config = oauthConfig(provider, base);
  if (!config.configured) {
    // Missing provider env names: send the user back with a neutral error code. No secret is shown.
    return NextResponse.redirect(`${base}/login?oauthError=unavailable`, 303);
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') === 'link' ? 'link' : 'signin';
  let linkUserId: string | null = null;
  if (mode === 'link') {
    const user = await resolveSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
    if (!user) return NextResponse.redirect(`${base}/login?next=${encodeURIComponent('/dashboard/account')}`, 303);
    if (user.role.isStaff) return NextResponse.redirect(`${base}/dashboard/account?oauthError=staff_refused`, 303);
    linkUserId = user.id;
  }

  const next = mode === 'signin' ? safeNextPath(url.searchParams.get('next')) : null;
  const { state, codeChallenge } = await createOAuthState({ provider, next, linkUserId });
  const authorizeUrl = buildAuthorizeUrl(provider, config, { state, codeChallenge });

  const response = NextResponse.redirect(authorizeUrl, 302);
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/auth/oauth',
    maxAge: Math.floor(OAUTH_STATE_TTL_MS / 1000),
  });
  return response;
}
