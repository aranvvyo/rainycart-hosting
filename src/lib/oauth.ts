import 'server-only';
import crypto from 'node:crypto';
import { prisma } from './prisma';
import { decryptSecret, encryptSecret, randomBase64Url, randomToken, sha256, timingSafeEqualString } from './crypto';
import { logError } from './logger';

export type OAuthProvider = 'google' | 'discord';
export const OAUTH_PROVIDERS: OAuthProvider[] = ['google', 'discord'];
export const OAUTH_STATE_COOKIE = 'rc_oauth_state';
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export function isOAuthProvider(value: string | null | undefined): value is OAuthProvider {
  return value === 'google' || value === 'discord';
}

interface ProviderEndpoints {
  authorizeUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  scopes: string;
}

const DEFAULT_ENDPOINTS: Record<OAuthProvider, ProviderEndpoints> = {
  google: {
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userInfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scopes: 'openid email profile',
  },
  discord: {
    authorizeUrl: 'https://discord.com/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    userInfoUrl: 'https://discord.com/api/users/@me',
    scopes: 'identify email',
  },
};

/** Endpoint overrides are test-only. Production always uses the official provider endpoints. */
function endpointOverride(name: string, fallback: string): string {
  if (process.env.NODE_ENV === 'production') return fallback;
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return raw.replace(/\/+$/, '');
  } catch {
    /* ignore invalid override */
  }
  return fallback;
}

export interface OAuthRuntimeConfig {
  provider: OAuthProvider;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizeUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  scopes: string;
  configured: boolean;
  missing: string[];
}

export function oauthConfig(provider: OAuthProvider, baseUrl?: string | null): OAuthRuntimeConfig {
  const prefix = provider === 'google' ? 'GOOGLE' : 'DISCORD';
  const clientId = (process.env[`${prefix}_CLIENT_ID`] ?? '').trim();
  const clientSecret = (process.env[`${prefix}_CLIENT_SECRET`] ?? '').trim();
  const base = (baseUrl || process.env.APP_URL || '').replace(/\/+$/, '');
  const defaults = DEFAULT_ENDPOINTS[provider];
  const missing: string[] = [];
  if (!clientId) missing.push(`${prefix}_CLIENT_ID`);
  if (!clientSecret) missing.push(`${prefix}_CLIENT_SECRET`);
  if (!base) missing.push('APP_URL');
  return {
    provider,
    clientId,
    clientSecret,
    redirectUri: `${base}/api/auth/oauth/${provider}/callback`,
    authorizeUrl: endpointOverride(`OAUTH_${prefix}_AUTHORIZE_URL`, defaults.authorizeUrl),
    tokenUrl: endpointOverride(`OAUTH_${prefix}_TOKEN_URL`, defaults.tokenUrl),
    userInfoUrl: endpointOverride(`OAUTH_${prefix}_USERINFO_URL`, defaults.userInfoUrl),
    scopes: defaults.scopes,
    configured: missing.length === 0,
    missing,
  };
}

export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length > 300) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (/[\r\n]/.test(value)) return null;
  return value;
}

export function buildAuthorizeUrl(provider: OAuthProvider, config: OAuthRuntimeConfig, input: { state: string; codeChallenge: string }): string {
  const url = new URL(config.authorizeUrl);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', config.scopes);
  url.searchParams.set('state', input.state);
  url.searchParams.set('code_challenge', input.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (provider === 'google') {
    url.searchParams.set('access_type', 'online');
    url.searchParams.set('prompt', 'select_account');
  } else {
    url.searchParams.set('prompt', 'consent');
  }
  return url.toString();
}

/** Creates a server-side state row and a PKCE verifier. Only the state hash is stored. */
export async function createOAuthState(input: { provider: OAuthProvider; next?: string | null; linkUserId?: string | null }): Promise<{
  state: string;
  codeVerifier: string;
  codeChallenge: string;
}> {
  const state = randomBase64Url(32);
  const codeVerifier = randomBase64Url(48);
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  await prisma.oAuthState.create({
    data: {
      stateHash: sha256(state),
      provider: input.provider,
      codeVerifier: encryptSecret(codeVerifier),
      next: safeNextPath(input.next),
      linkUserId: input.linkUserId ?? null,
      expiresAt: new Date(Date.now() + OAUTH_STATE_TTL_MS),
    },
  });
  // Housekeeping only: drop state rows that expired more than a day ago.
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }).catch(() => null);
  return { state, codeVerifier, codeChallenge };
}

export interface ConsumedOAuthState {
  provider: OAuthProvider;
  next: string | null;
  linkUserId: string | null;
  codeVerifier: string;
}

/** Atomically claims a state row once. Missing, wrong-provider, expired and reused states are rejected. */
export async function consumeOAuthState(state: string, provider: OAuthProvider): Promise<ConsumedOAuthState | null> {
  if (!state || state.length < 16 || state.length > 200) return null;
  const row = await prisma.oAuthState.findUnique({ where: { stateHash: sha256(state) } });
  if (!row || row.provider !== provider || row.usedAt || row.expiresAt <= new Date()) return null;
  const claimed = await prisma.oAuthState.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count !== 1) return null;
  try {
    return { provider, next: row.next, linkUserId: row.linkUserId, codeVerifier: decryptSecret(row.codeVerifier) };
  } catch {
    return null;
  }
}

export function stateMatches(expected: string, actual: string | null | undefined): boolean {
  if (!expected || !actual) return false;
  if (!timingSafeEqualString(expected, actual)) return false;
  return true;
}

export type TokenExchangeResult = { ok: true; accessToken: string } | { ok: false };

export async function exchangeOAuthCode(
  config: OAuthRuntimeConfig,
  input: { code: string; codeVerifier: string }
): Promise<TokenExchangeResult> {
  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      code_verifier: input.codeVerifier,
    });
    const response = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
    });
    if (!response.ok) return { ok: false };
    const json = (await response.json().catch(() => null)) as { access_token?: unknown } | null;
    const accessToken = typeof json?.access_token === 'string' && json.access_token.length > 0 ? json.access_token : null;
    if (!accessToken) return { ok: false };
    return { ok: true, accessToken };
  } catch (error) {
    logError('oauth.token_exchange_failed', error, { provider: config.provider });
    return { ok: false };
  }
}

export interface OAuthProfile {
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizeOAuthProfile(provider: OAuthProvider, raw: unknown): OAuthProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (provider === 'google') {
    const id = typeof data.sub === 'string' ? data.sub.trim() : '';
    if (!id) return null;
    return {
      providerAccountId: id,
      email: cleanEmail(data.email),
      emailVerified: data.email_verified === true,
      name: typeof data.name === 'string' ? data.name.trim().slice(0, 80) || null : null,
    };
  }
  const id = typeof data.id === 'string' ? data.id.trim() : '';
  if (!id) return null;
  const display = typeof data.global_name === 'string' && data.global_name.trim() ? data.global_name : data.username;
  return {
    providerAccountId: id,
    email: cleanEmail(data.email),
    emailVerified: data.verified === true,
    name: typeof display === 'string' ? display.trim().slice(0, 80) || null : null,
  };
}

export async function fetchOAuthProfile(config: OAuthRuntimeConfig, accessToken: string): Promise<OAuthProfile | null> {
  try {
    const response = await fetch(config.userInfoUrl, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const json = await response.json().catch(() => null);
    return normalizeOAuthProfile(config.provider, json);
  } catch (error) {
    logError('oauth.profile_fetch_failed', error, { provider: config.provider });
    return null;
  }
}

export type OAuthRefusal = 'unverified_email' | 'link_password_first' | 'staff_refused' | 'mfa_required' | 'account_blocked' | 'provider_conflict' | 'unavailable';

export type OAuthSignInResult = { ok: true; userId: string; isNew: boolean; provider: OAuthProvider } | { ok: false; reason: OAuthRefusal };

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002');
}

/** Unusable password marker for OAuth-only accounts. verifyPassword always rejects it. */
export function unusablePasswordHash(): string {
  return `oauth:no-password:${randomToken(24)}`;
}

export function hasUsablePassword(passwordHash: string | null | undefined): boolean {
  return Boolean(passwordHash && (passwordHash.startsWith('$argon2') || passwordHash.startsWith('$2')));
}

/**
 * Resolves an OAuth sign-in or link.
 * - Provider email must be verified.
 * - New users become verified ACTIVE customers with no usable password.
 * - Existing local accounts link only when their email is already verified.
 * - Staff and admin accounts are always refused.
 * - Accounts with MFA enabled must sign in with password plus authenticator code.
 */
export async function resolveOAuthSignIn(provider: OAuthProvider, profile: OAuthProfile): Promise<OAuthSignInResult> {
  if (!profile.email || !profile.emailVerified) return { ok: false, reason: 'unverified_email' };
  const email = profile.email.toLowerCase();

  const identity = await prisma.oAuthIdentity.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId: profile.providerAccountId } },
    include: { user: { include: { role: true } } },
  });
  if (identity) {
    const user = identity.user;
    if (user.role.isStaff) return { ok: false, reason: 'staff_refused' };
    if (user.status === 'BANNED' || user.status === 'SUSPENDED') return { ok: false, reason: 'account_blocked' };
    if (!user.emailVerifiedAt || user.status === 'PENDING') return { ok: false, reason: 'link_password_first' };
    if (user.twoFactorEnabled) return { ok: false, reason: 'mfa_required' };
    const now = new Date();
    await prisma.$transaction([
      prisma.oAuthIdentity.update({ where: { id: identity.id }, data: { lastUsedAt: now, email } }),
      prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now } }),
    ]);
    return { ok: true, userId: user.id, isNew: false, provider };
  }

  const existing = await prisma.user.findUnique({ where: { email }, include: { role: true } });
  if (existing) {
    if (existing.role.isStaff) return { ok: false, reason: 'staff_refused' };
    if (existing.status === 'BANNED' || existing.status === 'SUSPENDED') return { ok: false, reason: 'account_blocked' };
    if (!existing.emailVerifiedAt || existing.status === 'PENDING') return { ok: false, reason: 'link_password_first' };
    if (existing.twoFactorEnabled) return { ok: false, reason: 'mfa_required' };
    const otherProvider = await prisma.oAuthIdentity.findUnique({ where: { userId_provider: { userId: existing.id, provider } } });
    if (otherProvider) return { ok: false, reason: 'provider_conflict' };
    try {
      await prisma.$transaction([
        prisma.oAuthIdentity.create({ data: { userId: existing.id, provider, providerAccountId: profile.providerAccountId, email } }),
        prisma.user.update({ where: { id: existing.id }, data: { lastLoginAt: new Date() } }),
      ]);
    } catch (error) {
      if (isUniqueViolation(error)) return { ok: false, reason: 'provider_conflict' };
      throw error;
    }
    return { ok: true, userId: existing.id, isNew: false, provider };
  }

  const customerRole = await prisma.role.findUnique({ where: { key: 'CUSTOMER' } });
  if (!customerRole) return { ok: false, reason: 'unavailable' };
  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: profile.name || 'Customer',
          email,
          passwordHash: unusablePasswordHash(),
          roleId: customerRole.id,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          currency: 'USD',
          lastLoginAt: new Date(),
        },
      });
      await tx.wallet.create({ data: { userId: user.id } });
      await tx.oAuthIdentity.create({ data: { userId: user.id, provider, providerAccountId: profile.providerAccountId, email } });
      return user;
    });
    return { ok: true, userId: created.id, isNew: true, provider };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'provider_conflict' };
    throw error;
  }
}

export type OAuthLinkResult = { ok: true } | { ok: false; reason: 'unverified_email' | 'verify_email_first' | 'email_mismatch' | 'already_linked' | 'provider_conflict' | 'unavailable' };

/** Links a provider to a signed-in account. The provider email must be verified and match the account email. */
export async function linkOAuthIdentity(userId: string, provider: OAuthProvider, profile: OAuthProfile): Promise<OAuthLinkResult> {
  if (!profile.email || !profile.emailVerified) return { ok: false, reason: 'unverified_email' };
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { oauthIdentities: true } });
  if (!user) return { ok: false, reason: 'unavailable' };
  if (!user.emailVerifiedAt) return { ok: false, reason: 'verify_email_first' };
  if (user.email.toLowerCase() !== profile.email.toLowerCase()) return { ok: false, reason: 'email_mismatch' };

  const existingByAccount = await prisma.oAuthIdentity.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId: profile.providerAccountId } },
  });
  if (existingByAccount) {
    return existingByAccount.userId === user.id ? { ok: true } : { ok: false, reason: 'provider_conflict' };
  }
  if (user.oauthIdentities.some((identity) => identity.provider === provider)) {
    return { ok: false, reason: 'already_linked' };
  }
  try {
    await prisma.oAuthIdentity.create({ data: { userId: user.id, provider, providerAccountId: profile.providerAccountId, email: profile.email } });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'provider_conflict' };
    throw error;
  }
  return { ok: true };
}

export type OAuthUnlinkResult = { ok: true } | { ok: false; reason: 'not_linked' | 'last_method' };

/** Removes a linked provider unless it is the only remaining way to sign in. */
export async function unlinkOAuthProvider(userId: string, provider: OAuthProvider): Promise<OAuthUnlinkResult> {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { oauthIdentities: true } });
  if (!user) return { ok: false, reason: 'not_linked' };
  const identity = user.oauthIdentities.find((item) => item.provider === provider);
  if (!identity) return { ok: false, reason: 'not_linked' };
  const remaining = user.oauthIdentities.length - 1;
  if (!hasUsablePassword(user.passwordHash) && remaining === 0) return { ok: false, reason: 'last_method' };
  await prisma.oAuthIdentity.delete({ where: { id: identity.id } });
  return { ok: true };
}
