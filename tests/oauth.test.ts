import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const RUN = `oauth-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
const startedAt = new Date();

let prisma: typeof import('../src/lib/prisma').prisma;
let NextRequestCtor: typeof import('next/server').NextRequest;
let startGET: typeof import('../src/app/api/auth/oauth/[provider]/start/route').GET;
let callbackGET: typeof import('../src/app/api/auth/oauth/[provider]/callback/route').GET;
let oauthLib: typeof import('../src/lib/oauth');
let clearMemoryCache: typeof import('../src/lib/redis').clearMemoryCache;

const userIds: string[] = [];
const emails: string[] = [];
let ipCounter = 0;

async function setup() {
  if (!prisma) prisma = (await import('../src/lib/prisma')).prisma;
  if (!NextRequestCtor) NextRequestCtor = (await import('next/server')).NextRequest;
  if (!startGET) startGET = (await import('../src/app/api/auth/oauth/[provider]/start/route')).GET;
  if (!callbackGET) callbackGET = (await import('../src/app/api/auth/oauth/[provider]/callback/route')).GET;
  if (!oauthLib) oauthLib = await import('../src/lib/oauth');
  if (!clearMemoryCache) clearMemoryCache = (await import('../src/lib/redis')).clearMemoryCache;
  clearMemoryCache();
  process.env.APP_URL = 'http://localhost:3000';
  process.env.GOOGLE_CLIENT_ID = 'google-client-id.test';
  process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret.test';
  process.env.DISCORD_CLIENT_ID = 'discord-client-id.test';
  process.env.DISCORD_CLIENT_SECRET = 'discord-client-secret.test';
  process.env.OAUTH_GOOGLE_AUTHORIZE_URL = 'https://mock.oauth.test/google/authorize';
  process.env.OAUTH_GOOGLE_TOKEN_URL = 'https://mock.oauth.test/google/token';
  process.env.OAUTH_GOOGLE_USERINFO_URL = 'https://mock.oauth.test/google/userinfo';
  process.env.OAUTH_DISCORD_AUTHORIZE_URL = 'https://mock.oauth.test/discord/authorize';
  process.env.OAUTH_DISCORD_TOKEN_URL = 'https://mock.oauth.test/discord/token';
  process.env.OAUTH_DISCORD_USERINFO_URL = 'https://mock.oauth.test/discord/userinfo';
}

after(async () => {
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
  if (prisma) {
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } }).catch(() => []);
    const ids = [...new Set([...userIds, ...users.map((u) => u.id)])];
    if (ids.length > 0) {
      await prisma.oAuthIdentity.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.session.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.wallet.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.loginEvent.deleteMany({ where: { OR: [{ userId: { in: ids } }, { email: { in: emails } }] } }).catch(() => null);
      await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.backgroundJob.deleteMany({ where: { createdAt: { gte: startedAt } } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => null);
    }
    await prisma.oAuthState.deleteMany({ where: { createdAt: { gte: startedAt } } }).catch(() => null);
    await prisma.$disconnect();
  }
});

async function customerRole() {
  return prisma.role.upsert({
    where: { key: 'CUSTOMER' },
    create: { key: 'CUSTOMER', name: 'Customer', isStaff: false },
    update: { isStaff: false },
  });
}

async function staffRole() {
  return prisma.role.upsert({
    where: { key: 'ADMIN' },
    create: { key: 'ADMIN', name: 'Administrator', isStaff: true },
    update: { isStaff: true },
  });
}

function nextIp() {
  ipCounter += 1;
  return `203.0.113.${ipCounter}`;
}

function getRequest(url: string, cookie?: string) {
  return new NextRequestCtor(url, {
    method: 'GET',
    headers: {
      host: 'localhost:3000',
      'x-forwarded-for': nextIp(),
      ...(cookie ? { cookie } : {}),
    },
  });
}

function cookiePair(setCookies: string[], name: string): string | null {
  for (const raw of setCookies) {
    const first = raw.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  return null;
}

/** Installs a mock provider token + userinfo endpoint and returns a call counter. */
function mockProvider(provider: 'google' | 'discord', profile: Record<string, unknown>) {
  const calls = { token: 0, userinfo: 0 };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes(`/google/token`) || url.includes(`/discord/token`)) {
      calls.token += 1;
      const body = String(init?.body ?? '');
      assert.ok(body.includes('code_verifier='), 'token request must include the PKCE verifier');
      return new Response(JSON.stringify({ access_token: `${provider}-access-token-secret`, token_type: 'Bearer' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes(`/google/userinfo`) || url.includes(`/discord/userinfo`)) {
      calls.userinfo += 1;
      return new Response(JSON.stringify(profile), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  }) as typeof fetch;
  return calls;
}

async function startFlow(provider: 'google' | 'discord', options: { next?: string; cookie?: string; mode?: string } = {}) {
  const params = new URLSearchParams();
  if (options.next) params.set('next', options.next);
  if (options.mode) params.set('mode', options.mode);
  const url = `http://localhost:3000/api/auth/oauth/${provider}/start${params.size ? `?${params.toString()}` : ''}`;
  const response = await startGET(getRequest(url, options.cookie), { params: Promise.resolve({ provider }) });
  const location = response.headers.get('location') ?? '';
  const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [response.headers.get('set-cookie') ?? ''];
  return { response, location, setCookies, stateCookie: cookiePair(setCookies, oauthLib.OAUTH_STATE_COOKIE) };
}

function parseState(location: string): string {
  return new URL(location).searchParams.get('state') ?? '';
}

async function callbackRequest(provider: 'google' | 'discord', input: { state: string; stateCookie?: string | null; code?: string; cookie?: string; extraQuery?: string }) {
  const params = new URLSearchParams({ code: input.code ?? 'provider-auth-code-secret', state: input.state });
  const url = `http://localhost:3000/api/auth/oauth/${provider}/callback?${params.toString()}${input.extraQuery ?? ''}`;
  const cookie = [input.stateCookie, input.cookie].filter(Boolean).join('; ');
  const response = await callbackGET(getRequest(url, cookie || undefined), { params: Promise.resolve({ provider }) });
  const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [response.headers.get('set-cookie') ?? ''];
  return { response, location: response.headers.get('location') ?? '', setCookies };
}

function googleProfile(overrides: Record<string, unknown> = {}) {
  return { sub: `${RUN}-google-sub`, email: `${RUN}-google@example.test`, email_verified: true, name: 'OAuth Google User', ...overrides };
}

function discordProfile(overrides: Record<string, unknown> = {}) {
  return { id: `${RUN}-discord-id`, email: `${RUN}-discord@example.test`, verified: true, username: 'discorduser', global_name: 'OAuth Discord User', ...overrides };
}

test('OAuth start: builds provider URL with state, PKCE, scopes and redirect URI', async () => {
  await setup();
  mockProvider('google', googleProfile());
  const { response, location, stateCookie } = await startFlow('google', { next: '/dashboard/orders' });
  assert.equal(response.status, 302);
  const url = new URL(location);
  assert.equal(url.origin + url.pathname, 'https://mock.oauth.test/google/authorize');
  assert.equal(url.searchParams.get('client_id'), 'google-client-id.test');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/api/auth/oauth/google/callback');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'openid email profile');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok((url.searchParams.get('code_challenge') ?? '').length >= 40);
  assert.ok((url.searchParams.get('state') ?? '').length >= 32);
  assert.ok(stateCookie, 'state cookie must be set');
  assert.equal(location.includes('client_secret') || location.includes('google-client-secret.test'), false);

  const discord = await startFlow('discord');
  const discordUrl = new URL(discord.location);
  assert.equal(discordUrl.searchParams.get('scope'), 'identify email');
});

test('OAuth new Google user: creates verified ACTIVE customer with unusable password and starts a session', async () => {
  await setup();
  const role = await customerRole();
  const profile = googleProfile();
  emails.push(profile.email as string);
  const calls = mockProvider('google', profile);
  const started = await startFlow('google');
  const state = parseState(started.location);
  const result = await callbackRequest('google', { state, stateCookie: started.stateCookie });
  assert.equal(result.response.status, 303);
  assert.equal(new URL(result.location).pathname, '/dashboard');
  assert.equal(result.location.includes('access_token'), false);
  assert.equal(result.location.includes(profile.email as string), false);
  assert.equal(calls.token, 1);
  assert.equal(calls.userinfo, 1);

  const sessionCookie = cookiePair(result.setCookies, 'rc_session');
  assert.ok(sessionCookie, 'session cookie must be set');
  const rawCookie = result.setCookies.find((c) => c.startsWith('rc_session=')) ?? '';
  assert.match(rawCookie, /HttpOnly/i);
  assert.match(rawCookie, /SameSite=Lax/i);

  const user = await prisma.user.findUniqueOrThrow({ where: { email: profile.email as string } });
  userIds.push(user.id);
  assert.equal(user.roleId, role.id);
  assert.equal(user.status, 'ACTIVE');
  assert.ok(user.emailVerifiedAt, 'email must be verified');
  assert.ok(user.passwordHash.startsWith('oauth:no-password:'), 'OAuth-only account must not store a usable password hash');
  const { verifyPassword } = await import('../src/lib/password-hash');
  assert.equal(await verifyPassword('', user.passwordHash), false);
  assert.equal(await verifyPassword('oauth:no-password:', user.passwordHash), false);
  const identity = await prisma.oAuthIdentity.findUnique({
    where: { provider_providerAccountId: { provider: 'google', providerAccountId: profile.sub as string } },
  });
  assert.equal(identity?.userId, user.id);
  assert.equal(await prisma.wallet.count({ where: { userId: user.id } }), 1);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 1);
});

test('OAuth state mismatch is rejected and never calls the provider', async () => {
  await setup();
  await customerRole();
  const profile = googleProfile({ sub: `${RUN}-mismatch`, email: `${RUN}-mismatch@example.test` });
  emails.push(profile.email as string);
  const calls = mockProvider('google', profile);
  const started = await startFlow('google');
  const state = parseState(started.location);

  const badCookie = await callbackRequest('google', { state, stateCookie: `${oauthLib.OAUTH_STATE_COOKIE}=not-the-same-state-value` });
  assert.equal(badCookie.response.status, 303);
  assert.equal(new URL(badCookie.location).searchParams.get('oauthError'), 'state');
  assert.equal(cookiePair(badCookie.setCookies, 'rc_session'), null);

  const noCookie = await callbackRequest('google', { state, stateCookie: null });
  assert.equal(new URL(noCookie.location).searchParams.get('oauthError'), 'state');
  assert.equal(cookiePair(noCookie.setCookies, 'rc_session'), null);
  assert.equal(calls.token, 0, 'provider must not be called on state mismatch');
  assert.equal(await prisma.user.count({ where: { email: profile.email as string } }), 0);
});

test('OAuth state reuse is rejected', async () => {
  await setup();
  await customerRole();
  const profile = googleProfile({ sub: `${RUN}-reuse`, email: `${RUN}-reuse@example.test` });
  emails.push(profile.email as string);
  mockProvider('google', profile);
  const started = await startFlow('google');
  const state = parseState(started.location);
  const first = await callbackRequest('google', { state, stateCookie: started.stateCookie });
  assert.equal(new URL(first.location).pathname, '/dashboard');
  const user = await prisma.user.findUniqueOrThrow({ where: { email: profile.email as string } });
  userIds.push(user.id);

  const second = await callbackRequest('google', { state, stateCookie: started.stateCookie });
  assert.equal(second.response.status, 303);
  assert.equal(new URL(second.location).searchParams.get('oauthError'), 'state');
  assert.equal(cookiePair(second.setCookies, 'rc_session'), null);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 1);
});

test('OAuth rejects an unverified provider email and creates no account', async () => {
  await setup();
  await customerRole();
  const profile = googleProfile({ sub: `${RUN}-unverified`, email: `${RUN}-unverified@example.test`, email_verified: false });
  emails.push(profile.email as string);
  mockProvider('google', profile);
  const started = await startFlow('google');
  const result = await callbackRequest('google', { state: parseState(started.location), stateCookie: started.stateCookie });
  assert.equal(new URL(result.location).searchParams.get('oauthError'), 'unverified');
  assert.equal(cookiePair(result.setCookies, 'rc_session'), null);
  assert.equal(await prisma.user.count({ where: { email: profile.email as string } }), 0);

  const discord = discordProfile({ id: `${RUN}-unverified-d`, email: `${RUN}-unverified-d@example.test`, verified: false });
  emails.push(discord.email as string);
  mockProvider('discord', discord);
  const startedDiscord = await startFlow('discord');
  const resultDiscord = await callbackRequest('discord', { state: parseState(startedDiscord.location), stateCookie: startedDiscord.stateCookie });
  assert.equal(new URL(resultDiscord.location).searchParams.get('oauthError'), 'unverified');
  assert.equal(await prisma.user.count({ where: { email: discord.email as string } }), 0);
});

test('OAuth does not silently link an existing unverified local account', async () => {
  await setup();
  const role = await customerRole();
  const profile = googleProfile({ sub: `${RUN}-pending-sub`, email: `${RUN}-pending@example.test` });
  emails.push(profile.email as string);
  const existing = await prisma.user.create({
    data: { name: 'Pending Local', email: profile.email as string, passwordHash: 'x', roleId: role.id, status: 'PENDING', emailVerifiedAt: null },
  });
  userIds.push(existing.id);
  mockProvider('google', profile);
  const started = await startFlow('google');
  const result = await callbackRequest('google', { state: parseState(started.location), stateCookie: started.stateCookie });
  assert.equal(new URL(result.location).searchParams.get('oauthError'), 'link_password_first');
  assert.equal(cookiePair(result.setCookies, 'rc_session'), null);
  assert.equal(await prisma.oAuthIdentity.count({ where: { userId: existing.id } }), 0);
  assert.equal(await prisma.session.count({ where: { userId: existing.id } }), 0);
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
  assert.equal(fresh.status, 'PENDING');
  assert.equal(fresh.emailVerifiedAt, null);
});

test('OAuth refuses staff accounts and never creates a session or link', async () => {
  await setup();
  const role = await staffRole();
  const profile = googleProfile({ sub: `${RUN}-staff-sub`, email: `${RUN}-staff@example.test` });
  emails.push(profile.email as string);
  const staff = await prisma.user.create({
    data: { name: 'Staff User', email: profile.email as string, passwordHash: 'x', roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  userIds.push(staff.id);
  mockProvider('google', profile);
  const started = await startFlow('google');
  const result = await callbackRequest('google', { state: parseState(started.location), stateCookie: started.stateCookie });
  assert.equal(new URL(result.location).searchParams.get('oauthError'), 'staff_refused');
  assert.equal(cookiePair(result.setCookies, 'rc_session'), null);
  assert.equal(await prisma.oAuthIdentity.count({ where: { userId: staff.id } }), 0);
  assert.equal(await prisma.session.count({ where: { userId: staff.id } }), 0);
});

test('OAuth does not bypass MFA on a customer account', async () => {
  await setup();
  const role = await customerRole();
  const profile = discordProfile({ id: `${RUN}-mfa-id`, email: `${RUN}-mfa@example.test` });
  emails.push(profile.email as string);
  const user = await prisma.user.create({
    data: { name: 'MFA Customer', email: profile.email as string, passwordHash: 'x', roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date(), twoFactorEnabled: true },
  });
  userIds.push(user.id);
  mockProvider('discord', profile);
  const started = await startFlow('discord');
  const result = await callbackRequest('discord', { state: parseState(started.location), stateCookie: started.stateCookie });
  assert.equal(new URL(result.location).searchParams.get('oauthError'), 'mfa_required');
  assert.equal(cookiePair(result.setCookies, 'rc_session'), null);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
});

test('OAuth links an existing verified local customer and signs in', async () => {
  await setup();
  const role = await customerRole();
  const { hashPassword, verifyPassword } = await import('../src/lib/password-hash');
  const profile = discordProfile({ id: `${RUN}-verified-d-id`, email: `${RUN}-verified-d@example.test` });
  emails.push(profile.email as string);
  const passwordHash = await hashPassword('CustomerPass!8');
  const user = await prisma.user.create({
    data: { name: 'Verified Local', email: profile.email as string, passwordHash, roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  userIds.push(user.id);
  mockProvider('discord', profile);
  const started = await startFlow('discord');
  const result = await callbackRequest('discord', { state: parseState(started.location), stateCookie: started.stateCookie });
  assert.equal(new URL(result.location).pathname, '/dashboard');
  assert.ok(cookiePair(result.setCookies, 'rc_session'));
  const identity = await prisma.oAuthIdentity.findUnique({
    where: { provider_providerAccountId: { provider: 'discord', providerAccountId: profile.id as string } },
  });
  assert.equal(identity?.userId, user.id);
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(fresh.passwordHash, passwordHash);
  assert.equal(await verifyPassword('CustomerPass!8', fresh.passwordHash), true);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 1);
});

test('OAuth link mode links only matching verified provider email to the signed-in account', async () => {
  await setup();
  const role = await customerRole();
  const { randomToken, sha256 } = await import('../src/lib/crypto');
  const email = `${RUN}-link@example.test`;
  emails.push(email);
  const user = await prisma.user.create({
    data: { name: 'Link User', email, passwordHash: 'x', roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  userIds.push(user.id);
  const sessionToken = randomToken(32);
  await prisma.session.create({ data: { userId: user.id, tokenHash: sha256(sessionToken), csrfToken: 'csrf', expiresAt: new Date(Date.now() + 3600_000) } });
  const sessionCookie = `rc_session=${sessionToken}`;

  mockProvider('google', googleProfile({ sub: `${RUN}-link-other-sub`, email: `${RUN}-other@example.test` }));
  const startedMismatch = await startFlow('google', { mode: 'link', cookie: sessionCookie });
  const mismatch = await callbackRequest('google', { state: parseState(startedMismatch.location), stateCookie: startedMismatch.stateCookie, cookie: sessionCookie });
  assert.equal(new URL(mismatch.location).searchParams.get('oauthError'), 'email_mismatch');
  assert.equal(await prisma.oAuthIdentity.count({ where: { userId: user.id } }), 0);

  mockProvider('google', googleProfile({ sub: `${RUN}-link-sub`, email }));
  const started = await startFlow('google', { mode: 'link', cookie: sessionCookie });
  const linked = await callbackRequest('google', { state: parseState(started.location), stateCookie: started.stateCookie, cookie: sessionCookie });
  assert.equal(new URL(linked.location).pathname, '/dashboard/account');
  assert.equal(new URL(linked.location).searchParams.get('linked'), 'google');
  const identity = await prisma.oAuthIdentity.findUnique({
    where: { provider_providerAccountId: { provider: 'google', providerAccountId: `${RUN}-link-sub` } },
  });
  assert.equal(identity?.userId, user.id);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 1, 'linking must not create another session');
});

test('OAuth unlink is refused when it would leave no sign-in method', async () => {
  await setup();
  const role = await customerRole();
  const email = `${RUN}-unlink@example.test`;
  emails.push(email);
  const oauthOnly = await prisma.user.create({
    data: { name: 'OAuth Only', email, passwordHash: 'oauth:no-password:fixed', roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  userIds.push(oauthOnly.id);
  await prisma.oAuthIdentity.create({ data: { userId: oauthOnly.id, provider: 'google', providerAccountId: `${RUN}-unlink-google`, email } });

  const refused = await oauthLib.unlinkOAuthProvider(oauthOnly.id, 'google');
  assert.deepEqual(refused, { ok: false, reason: 'last_method' });
  assert.equal(await prisma.oAuthIdentity.count({ where: { userId: oauthOnly.id } }), 1);

  await prisma.oAuthIdentity.create({ data: { userId: oauthOnly.id, provider: 'discord', providerAccountId: `${RUN}-unlink-discord`, email } });
  assert.deepEqual(await oauthLib.unlinkOAuthProvider(oauthOnly.id, 'google'), { ok: true });
  assert.deepEqual(await oauthLib.unlinkOAuthProvider(oauthOnly.id, 'discord'), { ok: false, reason: 'last_method' });

  const { hashPassword } = await import('../src/lib/password-hash');
  const withPassword = await prisma.user.create({
    data: { name: 'With Password', email: `${RUN}-unlink-pw@example.test`, passwordHash: await hashPassword('Password!8'), roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  emails.push(withPassword.email);
  userIds.push(withPassword.id);
  await prisma.oAuthIdentity.create({ data: { userId: withPassword.id, provider: 'google', providerAccountId: `${RUN}-unlink-pw-google`, email: withPassword.email } });
  assert.deepEqual(await oauthLib.unlinkOAuthProvider(withPassword.id, 'google'), { ok: true });
  assert.equal(await prisma.oAuthIdentity.count({ where: { userId: withPassword.id } }), 0);
});

test('OAuth state cookie: start sets a scoped HttpOnly cookie and callback clears it', async () => {
  await setup();
  await customerRole();
  const profile = googleProfile({ sub: `${RUN}-cookie-sub`, email: `${RUN}-cookie@example.test` });
  emails.push(profile.email as string);
  mockProvider('google', profile);
  const started = await startFlow('google');
  const rawStart = started.setCookies.find((c) => c.startsWith(`${oauthLib.OAUTH_STATE_COOKIE}=`)) ?? '';
  assert.ok(rawStart, 'start must set the state cookie');
  assert.match(rawStart, /HttpOnly/i);
  assert.match(rawStart, /SameSite=Lax/i);
  assert.match(rawStart, /Path=\/api\/auth\/oauth/i);
  assert.match(rawStart, new RegExp(`Max-Age=${Math.floor(oauthLib.OAUTH_STATE_TTL_MS / 1000)}`, 'i'));
  assert.equal(rawStart.includes('google-client-secret.test'), false);

  const result = await callbackRequest('google', { state: parseState(started.location), stateCookie: started.stateCookie });
  assert.equal(new URL(result.location).pathname, '/dashboard');
  const rawClear = result.setCookies.find((c) => c.startsWith(`${oauthLib.OAUTH_STATE_COOKIE}=`)) ?? '';
  assert.ok(rawClear, 'callback must clear the state cookie');
  assert.match(rawClear, /Max-Age=0/i);
  assert.match(rawClear, /Path=\/api\/auth\/oauth/i);
  assert.ok(cookiePair(result.setCookies, 'rc_session'), 'session cookie is set after success');
});

test('OAuth state bound to the provider and expiry is rejected with no session', async () => {
  await setup();
  await customerRole();
  const profile = googleProfile({ sub: `${RUN}-bind-sub`, email: `${RUN}-bind@example.test` });
  emails.push(profile.email as string);
  const calls = mockProvider('google', profile);

  const started = await startFlow('google');
  const state = parseState(started.location);
  const crossProvider = await callbackRequest('discord', { state, stateCookie: started.stateCookie });
  assert.equal(crossProvider.response.status, 303);
  assert.equal(new URL(crossProvider.location).searchParams.get('oauthError'), 'state');
  assert.equal(cookiePair(crossProvider.setCookies, 'rc_session'), null);
  assert.equal(calls.token, 0, 'provider must not be called for a wrong-provider state');

  const { sha256 } = await import('../src/lib/crypto');
  await prisma.oAuthState.updateMany({ where: { stateHash: sha256(state) }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  const expired = await callbackRequest('google', { state, stateCookie: started.stateCookie });
  assert.equal(new URL(expired.location).searchParams.get('oauthError'), 'state');
  assert.equal(cookiePair(expired.setCookies, 'rc_session'), null);
  assert.equal(calls.token, 0, 'provider must not be called for an expired state');
  assert.equal(await prisma.user.count({ where: { email: profile.email as string } }), 0);
});

test('OAuth provider errors: access denied, token error, missing token, profile error and network failure are refused safely', async () => {
  await setup();
  const role = await customerRole();
  const { randomToken, sha256 } = await import('../src/lib/crypto');

  // Provider redirects back with error=access_denied -> cancelled.
  mockProvider('google', googleProfile());
  const cancelledStart = await startFlow('google');
  const cancelled = await callbackGET(
    getRequest(
      `http://localhost:3000/api/auth/oauth/google/callback?error=access_denied&state=${parseState(cancelledStart.location)}`,
      cancelledStart.stateCookie ?? undefined
    ),
    { params: Promise.resolve({ provider: 'google' }) }
  );
  assert.equal(cancelled.status, 303);
  assert.equal(new URL(cancelled.headers.get('location') ?? '').searchParams.get('oauthError'), 'cancelled');

  type FailureMode = 'token_400' | 'token_no_token' | 'token_network' | 'userinfo_500' | 'userinfo_network';
  const modes: FailureMode[] = ['token_400', 'token_no_token', 'token_network', 'userinfo_500', 'userinfo_network'];
  for (const mode of modes) {
    const profile = googleProfile({ sub: `${RUN}-err-${mode}`, email: `${RUN}-err-${mode}@example.test` });
    emails.push(profile.email as string);
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/google/token')) {
        if (mode === 'token_network') throw new Error('network down');
        if (mode === 'token_400') {
          return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'provider-secret-detail' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ token_type: 'Bearer' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/google/userinfo')) {
        if (mode === 'userinfo_network') throw new Error('network down');
        if (mode === 'userinfo_500') return new Response('upstream error', { status: 500 });
        return new Response(JSON.stringify(profile), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error(`Unexpected fetch in test: ${url}`);
    }) as typeof fetch;

    const started = await startFlow('google');
    const result = await callbackRequest('google', { state: parseState(started.location), stateCookie: started.stateCookie });
    assert.equal(result.response.status, 303, mode);
    assert.equal(new URL(result.location).pathname, '/login', mode);
    assert.equal(new URL(result.location).searchParams.get('oauthError'), 'failed', mode);
    assert.equal(cookiePair(result.setCookies, 'rc_session'), null, `${mode} must not create a session`);
    assert.equal(result.location.includes('provider-secret-detail'), false, `${mode} must not leak provider details`);
    assert.equal(result.location.includes('token'), false, `${mode} must not put token details in the URL`);
    assert.equal(await prisma.user.count({ where: { email: profile.email as string } }), 0, `${mode} must not create an account`);
  }

  // Link mode token error returns to the account page with failed and does not create a session.
  const email = `${RUN}-linkerr@example.test`;
  emails.push(email);
  const user = await prisma.user.create({
    data: { name: 'Link Error User', email, passwordHash: 'x', roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  userIds.push(user.id);
  const sessionToken = randomToken(32);
  await prisma.session.create({ data: { userId: user.id, tokenHash: sha256(sessionToken), csrfToken: 'csrf', expiresAt: new Date(Date.now() + 3600_000) } });
  const sessionCookie = `rc_session=${sessionToken}`;
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
  const linkStart = await startFlow('google', { mode: 'link', cookie: sessionCookie });
  const linkErr = await callbackRequest('google', { state: parseState(linkStart.location), stateCookie: linkStart.stateCookie, cookie: sessionCookie });
  assert.equal(new URL(linkErr.location).pathname, '/dashboard/account');
  assert.equal(new URL(linkErr.location).searchParams.get('oauthError'), 'failed');
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 1, 'link failure must not add a session');
  assert.equal(await prisma.oAuthIdentity.count({ where: { userId: user.id } }), 0, 'link failure must not link the provider');
});

test('OAuth start without provider env names redirects with unavailable and never calls the provider', async () => {
  await setup();
  delete process.env.GOOGLE_CLIENT_ID;
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    throw new Error('provider must not be called');
  }) as typeof fetch;
  const response = await startGET(getRequest('http://localhost:3000/api/auth/oauth/google/start'), {
    params: Promise.resolve({ provider: 'google' }),
  });
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location') ?? '').searchParams.get('oauthError'), 'unavailable');
  assert.equal(called, false);
  await setup();
});
