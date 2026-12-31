import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  canAccessAdmin,
  createSession,
  destroyCurrentSession,
  getCurrentUser,
  hashPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordNeedsRehash,
  validatePassword,
  verifyPassword,
} from '@/lib/auth';
import { decryptSecret, encryptSecret, randomToken, sha256 } from '@/lib/crypto';
import { audit, fail, getClientIp, isSameOrigin, ok, rateLimit, tooMany } from '@/lib/http';
import { sendEmail } from '@/lib/email';
import { newLoginEmail, passwordChangedEmail, passwordResetEmail, welcomeEmail } from '@/lib/email-templates';
import { enqueueEmail } from '@/lib/email-queue';
import { createOtpChallenge, otpConfig, verifyOtpChallenge, type OtpPurpose } from '@/lib/otp';
import { signupEmailVerificationEnabled } from '@/lib/signup-verification';
import { CURRENCY_CODES } from '@/lib/constants';
import { generateTotpSecret, otpauthUrl, totpCode, verifyTotp } from '@/lib/totp';
import { notify } from '@/lib/notifications';
import { recordLoginEvent } from '@/lib/admin-team';
import { loginLockoutRetryAfter } from '@/lib/login-guard';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const emailSchema = z.string().trim().toLowerCase().email().max(200);
const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
// LOGIN is accepted by the parser only so the route can return a clear "no longer used" message.
const purposeSchema = z.enum(['REGISTER', 'LOGIN', 'EMAIL_VERIFY']);
const OTP_PURPOSES = ['REGISTER', 'EMAIL_VERIFY'] as const;

/** Banned and suspended accounts cannot sign in or receive verification codes. */
function blockedAccountMessage(status: string): string | null {
  if (status === 'BANNED') return 'This account is banned. Contact support for help.';
  if (status === 'SUSPENDED') return 'This account is suspended. Contact support for help.';
  return null;
}

function appUrl(request: NextRequest): string {
  return (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, '');
}

async function issueVerificationToken(userId: string, type: 'EMAIL_VERIFY' | 'RESET_PASSWORD', ttlMs: number) {
  const token = randomToken(32);
  await prisma.verificationToken.create({
    data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) },
  });
  return token;
}

function otpResponse(result: Awaited<ReturnType<typeof createOtpChallenge>>) {
  return {
    otpRequired: true,
    sent: result.sent,
    expiresInSeconds: result.expiresInSeconds,
    cooldown: result.cooldown,
    retryAfterSeconds: result.retryAfterSeconds,
  };
}

/** Email was not delivered. A code is never returned to the client. */
function otpDeliveryFailed(result: Awaited<ReturnType<typeof createOtpChallenge>>): boolean {
  return !result.sent && !result.cooldown;
}

/** Same response shape as a sent sign-up code, so existing accounts cannot be detected. */
function neutralSignupOtpResponse() {
  const config = otpConfig();
  return {
    otpRequired: true,
    sent: true,
    expiresInSeconds: config.expirySeconds,
    cooldown: false,
    retryAfterSeconds: config.resendCooldownSeconds,
  };
}


export async function POST(request: NextRequest, context: { params: Promise<{ action: string[] }> }) {
  const { action } = await context.params;
  const route = action.join('/');
  if (!isSameOrigin(request)) return fail('Cross-site request blocked.', 403);
  const ip = getClientIp(request);

  try {
    switch (route) {
      case 'register': {
        const limited = await rateLimit(`register:${ip}`, 8, 60 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const body = await request.json().catch(() => null);
        const parsed = z
          .object({
            name: z.string().trim().min(2).max(80),
            email: emailSchema,
            password: passwordSchema,
            currency: z.enum(CURRENCY_CODES as [string, ...string[]]).optional(),
            referralCode: z.string().trim().max(40).optional().nullable(),
          })
          .safeParse(body);
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the form and try again.', 422);
        const passwordError = validatePassword(parsed.data.password);
        if (passwordError) return fail(passwordError, 422);

        // Server-side switch. When verification is off, the client never receives an OTP step.
        const verificationRequired = signupEmailVerificationEnabled();

        const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
        if (existing && !verificationRequired) {
          // Same response shape as a new sign-up so the form cannot be used to probe for accounts.
          // No code is issued and no account fields are changed here.
          return ok({ email: parsed.data.email, registered: true, redirect: '/dashboard' });
        }
        if (existing) {
          // Do not reveal whether an account exists. Only an unverified pending account with the
          // same password can resume registration; verified accounts must sign in or reset password.
          if (existing.status === 'PENDING' && !existing.emailVerifiedAt && (await verifyPassword(parsed.data.password, existing.passwordHash))) {
            const otp = await createOtpChallenge({ email: existing.email, userId: existing.id, purpose: 'REGISTER', ip });
            if (otpDeliveryFailed(otp)) return fail('We could not send your verification code right now. Please try again shortly.', 502);
            return ok({ email: existing.email, ...otpResponse(otp) });
          }
          return ok({ email: parsed.data.email, ...neutralSignupOtpResponse() });
        }

        const customerRole = await prisma.role.findUnique({ where: { key: 'CUSTOMER' } });
        if (!customerRole) {
          // Operator detail goes to logs only. Customers see a neutral message.
          logError('auth.register.missing_customer_role', new Error('CUSTOMER role row not found'), { hint: 'run npm run db:init-roles -- --apply' });
          return fail('Sign-up is temporarily unavailable while account setup finishes. Please try again shortly or contact support.', 503);
        }
        const passwordHash = await hashPassword(parsed.data.password);
        let user;
        try {
          user = await prisma.$transaction(async (tx) => {
            const created = await tx.user.create({
              data: {
                name: parsed.data.name,
                email: parsed.data.email,
                passwordHash,
                roleId: customerRole.id,
                currency: (parsed.data.currency as 'USD') ?? 'USD',
                // Without email verification the account is active but emailVerifiedAt stays null,
                // so orders, wallet actions and applications remain blocked until verified.
                status: verificationRequired ? 'PENDING' : 'ACTIVE',
              },
            });
            await tx.wallet.create({ data: { userId: created.id } });
            return created;
          });
        } catch (error) {
          // Concurrent duplicate registration: keep the same neutral shape instead of a 500.
          if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002') {
            return ok({ email: parsed.data.email, ...neutralSignupOtpResponse() });
          }
          throw error;
        }
        if (parsed.data.referralCode) {
          const affiliate = await prisma.affiliate.findFirst({
            where: { referralCode: parsed.data.referralCode.toUpperCase(), status: 'ACTIVE' },
          });
          if (affiliate && affiliate.userId !== user.id) {
            await prisma.referral.create({ data: { affiliateId: affiliate.id, referredUserId: user.id } }).catch(() => null);
          }
        }
        if (!verificationRequired) {
          // Direct sign-in: the session is created now, emailVerifiedAt stays null, so orders, wallet
          // actions and applications remain blocked until the email is actually verified.
          await createSession(user.id, { ip, userAgent: request.headers.get('user-agent') });
          await audit({ userId: user.id, action: 'auth.register_unverified', entity: 'User', entityId: user.id, ip });
          return ok({ email: user.email, registered: true, redirect: '/dashboard' });
        }
        const otp = await createOtpChallenge({ email: user.email, userId: user.id, purpose: 'REGISTER', ip });
        await audit({ userId: user.id, action: 'auth.register_pending', entity: 'User', entityId: user.id, ip });
        if (otpDeliveryFailed(otp)) return fail('We could not send your verification code right now. Please try again shortly.', 502);
        return ok({ email: user.email, ...otpResponse(otp) });
      }

      case 'verify-otp': {
        const limited = await rateLimit(`verify-otp:${ip}`, 10, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const parsed = z
          .object({ email: emailSchema, code: z.string().trim().min(4).max(10), purpose: purposeSchema })
          .safeParse(await request.json().catch(() => null));
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Enter the 6-digit code from your email.', 422);
        const accountLimited = await rateLimit(`verify-otp-account:${parsed.data.email}`, 10, 15 * 60 * 1000);
        if (!accountLimited.allowed) return tooMany(accountLimited.retryAfter);
        const purpose = parsed.data.purpose as OtpPurpose;
        if (purpose !== 'REGISTER' && purpose !== 'EMAIL_VERIFY') {
          return fail('Sign-in codes are no longer used. Sign in with your email and password.', 400);
        }
        const verified = await verifyOtpChallenge({ email: parsed.data.email, purpose, code: parsed.data.code });
        if (!verified.ok) {
          const target = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, role: { select: { isStaff: true } } } }).catch(() => null);
          if (target) {
            await recordLoginEvent({ userId: target.id, email: parsed.data.email, actor: target.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: false, reason: 'invalid_otp', ip, userAgent: request.headers.get('user-agent') });
          }
          return fail(verified.error, 400, verified.attemptsLeft !== undefined ? { attemptsLeft: verified.attemptsLeft } : undefined);
        }
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, include: { role: true } });
        if (!user) return fail('This code is no longer valid. Request a new code.', 400);
        const blocked = blockedAccountMessage(user.status);
        if (blocked) return fail(blocked, 403);

        const now = new Date();
        if (purpose === 'EMAIL_VERIFY') {
          await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: user.emailVerifiedAt ?? now, ...(user.status === 'PENDING' ? { status: 'ACTIVE' } : {}) } });
          await notify(user.id, { title: 'Email verified', body: 'Your email address is confirmed. You can now place orders.', type: 'SUCCESS', link: '/dashboard' });
          await audit({ userId: user.id, action: 'auth.email_verified', entity: 'User', entityId: user.id, ip });
          return ok({ verified: true, redirect: '/dashboard' });
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: user.emailVerifiedAt ?? now, lastLoginAt: now, ...(purpose === 'REGISTER' && user.status === 'PENDING' ? { status: 'ACTIVE' } : {}) },
        });
        await createSession(user.id, { ip, userAgent: request.headers.get('user-agent') });
        await recordLoginEvent({ userId: user.id, email: user.email, actor: user.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: true, reason: 'otp', ip, userAgent: request.headers.get('user-agent') });
        await audit({ userId: user.id, action: purpose === 'REGISTER' ? 'auth.register_verified' : 'auth.login_verified', entity: 'User', entityId: user.id, ip });
        if (purpose === 'REGISTER') {
          await notify(user.id, { title: 'Welcome to Swappy', body: 'Your email is verified. You can now order servers and top up your wallet.', type: 'SUCCESS', link: '/dashboard' });
          await enqueueEmail({ to: user.email, content: welcomeEmail(user.name), idempotencyKey: `welcome:${user.id}` });
        } else {
          await enqueueEmail({ to: user.email, content: newLoginEmail({ ip, time: now }), idempotencyKey: `login:${user.id}:${Date.now()}` });
        }
        const redirect = user.role.isStaff ? '/admin' : '/dashboard';
        return ok({ user: { id: user.id, name: user.name, email: user.email, role: user.role.key }, redirect });
      }

      case 'resend-otp': {
        const limited = await rateLimit(`resend-otp:${ip}`, 10, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const rawBody = (await request.json().catch(() => null)) as { purpose?: unknown } | null;
        if (rawBody?.purpose === 'LOGIN') {
          return fail('Sign-in codes are no longer used. Sign in with your email and password.', 400);
        }
        const parsed = z
          .object({ email: emailSchema, purpose: z.enum(OTP_PURPOSES) })
          .safeParse(rawBody);
        if (!parsed.success) return fail('Enter a valid email address.', 422);
        const accountLimited = await rateLimit(`resend-otp-account:${parsed.data.email}`, 10, 15 * 60 * 1000);
        if (!accountLimited.allowed) return tooMany(accountLimited.retryAfter);
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, include: { role: true } });
        if (!user || user.status === 'SUSPENDED' || user.status === 'BANNED') {
          // Same shape as the normal cooldown response to prevent account enumeration.
          return ok({ otpRequired: true, sent: false, expiresInSeconds: otpConfig().expirySeconds, cooldown: true, retryAfterSeconds: otpConfig().resendCooldownSeconds });
        }
        const purpose = parsed.data.purpose as OtpPurpose;
        if (purpose === 'REGISTER' && (user.emailVerifiedAt || user.status === 'ACTIVE')) {
          return ok({ otpRequired: true, sent: false, expiresInSeconds: otpConfig().expirySeconds, cooldown: true, retryAfterSeconds: otpConfig().resendCooldownSeconds });
        }
        const otp = await createOtpChallenge({ email: user.email, userId: user.id, purpose, ip });
        if (otpDeliveryFailed(otp)) return fail('We could not send your code right now. Please try again shortly.', 502);
        return ok({ email: user.email, ...otpResponse(otp), sent: otp.sent });
      }

      case 'login': {
        const body = await request.json().catch(() => null);
        const parsed = z
          .object({
            email: emailSchema,
            password: z.string().min(1).max(200),
            token: z.string().trim().optional().nullable(),
            staffOnly: z.boolean().optional(),
            remember: z.boolean().optional(),
          })
          .safeParse(body);
        if (!parsed.success) return fail('Enter your email and password.', 422);
        const ipLimited = await rateLimit(`login-ip:${ip}`, 10, 15 * 60 * 1000);
        if (!ipLimited.allowed) return tooMany(ipLimited.retryAfter);
        const accountLimited = await rateLimit(`login-account:${parsed.data.email}`, 10, 15 * 60 * 1000);
        if (!accountLimited.allowed) return tooMany(accountLimited.retryAfter);
        const userAgent = request.headers.get('user-agent');
        // Account lockout applies across IPs so rotating IPs cannot brute-force one account.
        const lockoutRetry = await loginLockoutRetryAfter(parsed.data.email);
        if (lockoutRetry !== null) {
          await audit({ action: 'auth.login_locked', entity: 'User', metadata: { staffOnly: Boolean(parsed.data.staffOnly) }, ip });
          return NextResponse.json(
            { ok: false, error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.', retryAfterSeconds: lockoutRetry },
            { status: 429, headers: { 'Retry-After': String(lockoutRetry) } }
          );
        }
        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email },
          include: { role: { include: { permissions: { include: { permission: true } } } } },
        });
        const valid = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false;
        const staffAllowed = Boolean(user && canAccessAdmin(user));
        if (!user || !valid || (parsed.data.staffOnly && !staffAllowed)) {
          await audit({ userId: user?.id ?? null, action: 'auth.login_failed', entity: 'User', entityId: user?.id ?? null, metadata: { staffOnly: Boolean(parsed.data.staffOnly) }, ip });
          await recordLoginEvent({ userId: user?.id ?? null, email: parsed.data.email, actor: user?.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: false, reason: parsed.data.staffOnly && user && valid ? 'not_staff' : 'invalid_credentials', ip, userAgent });
          return fail('Email or password is incorrect.', 401);
        }
        if (user.status === 'SUSPENDED' || user.status === 'BANNED') {
          await recordLoginEvent({ userId: user.id, email: user.email, actor: user.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: false, reason: user.status === 'BANNED' ? 'banned' : 'suspended', ip, userAgent });
          return fail(blockedAccountMessage(user.status) ?? 'This account cannot sign in.', 403);
        }
        if (user.status === 'PENDING') return fail('Verify your email address before signing in.', 403);
        if (user.twoFactorEnabled) {
          if (!parsed.data.token) return fail('Enter the 6-digit code from your authenticator app.', 401, { requires2FA: true });
          let secret: string;
          try {
            secret = decryptSecret(user.twoFactorSecret);
          } catch {
            return fail('Two-factor authentication is misconfigured. Contact support.', 500);
          }
          if (!verifyTotp(secret, parsed.data.token)) {
            await audit({ userId: user.id, action: 'auth.2fa_failed', entity: 'User', entityId: user.id, ip });
            await recordLoginEvent({ userId: user.id, email: user.email, actor: user.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: false, reason: 'invalid_2fa', ip, userAgent });
            return fail('That authentication code is not valid.', 401, { requires2FA: true });
          }
        }
        // Upgrade legacy bcrypt hashes to Argon2id after a successful password check.
        if (passwordNeedsRehash(user.passwordHash)) {
          await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data.password) } }).catch(() => null);
        }
        const now = new Date();
        await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
        // Password-only sign-in: create the HTTP-only session directly. No email OTP is sent or required.
        await createSession(user.id, { ip, userAgent, remember: parsed.data.remember !== false });
        const redirect = canAccessAdmin(user) ? '/admin' : '/dashboard';
        await recordLoginEvent({ userId: user.id, email: user.email, actor: user.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: true, reason: 'password', ip, userAgent });
        await audit({ userId: user.id, action: 'auth.login', entity: 'User', entityId: user.id, metadata: { staffOnly: Boolean(parsed.data.staffOnly), role: user.role.key, remember: parsed.data.remember !== false }, ip });
        await enqueueEmail({ to: user.email, content: newLoginEmail({ ip, time: now }), idempotencyKey: `login:${user.id}:${Date.now()}` });
        return ok({ user: { id: user.id, name: user.name, email: user.email, role: user.role.key }, redirect });
      }

      case 'logout': {
        await destroyCurrentSession();
        return ok({ loggedOut: true });
      }

      case 'verify-email': {
        const body = await request.json().catch(() => null);
        const token = typeof body?.token === 'string' ? body.token : '';
        if (!token || token.length > 200) return fail('Verification link is invalid.', 400);
        const row = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
        if (!row || row.type !== 'EMAIL_VERIFY' || row.usedAt || row.expiresAt < new Date()) {
          return fail('This verification link is invalid or has expired. Request a new one from your profile.', 400);
        }
        // Claim the token atomically so two concurrent requests cannot both use the same link.
        const verified = await prisma.$transaction(async (tx) => {
          const claimed = await tx.verificationToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
          if (claimed.count !== 1) return false;
          const current = await tx.user.findUnique({ where: { id: row.userId }, select: { status: true } });
          await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date(), ...(current?.status === 'PENDING' ? { status: 'ACTIVE' } : {}) } });
          return true;
        });
        if (!verified) return fail('This verification link is invalid or has expired. Request a new one from your profile.', 400);
        await notify(row.userId, { title: 'Email verified', body: 'Your email address is confirmed. You can now place orders.', type: 'SUCCESS', link: '/dashboard' });
        await audit({ userId: row.userId, action: 'auth.email_verified', entity: 'User', entityId: row.userId, ip });
        return ok({ verified: true });
      }

      case 'resend-verification': {
        const user = await getCurrentUser();
        if (!user) return fail('Sign in first.', 401);
        if (user.emailVerifiedAt) return ok({ alreadyVerified: true });
        const limited = await rateLimit(`resend-verify:${user.id}`, 3, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const otp = await createOtpChallenge({ email: user.email, userId: user.id, purpose: 'EMAIL_VERIFY', ip });
        if (otpDeliveryFailed(otp)) return fail('We could not send the verification code right now. Please try again shortly.', 502);
        return ok({ email: user.email, ...otpResponse(otp) });
      }

      case 'forgot-password': {
        const limited = await rateLimit(`forgot:${ip}`, 5, 30 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const body = await request.json().catch(() => null);
        const parsed = z.object({ email: emailSchema }).safeParse(body);
        if (!parsed.success) return fail('Enter a valid email address.', 422);
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
        if (user && user.status !== 'SUSPENDED' && user.status !== 'BANNED') {
          // A new reset link invalidates older unused reset links for this account.
          await prisma.verificationToken.updateMany({ where: { userId: user.id, type: 'RESET_PASSWORD', usedAt: null }, data: { usedAt: new Date() } });
          const token = await issueVerificationToken(user.id, 'RESET_PASSWORD', 60 * 60 * 1000);
          const link = `${appUrl(request)}/reset-password?token=${token}`;
          const mail = passwordResetEmail(link);
          const delivery = await sendEmail({ to: user.email, subject: mail.subject, html: mail.html, text: mail.text });
          if (!delivery.delivered) logError('auth.reset_email_not_delivered', new Error(delivery.error ?? 'Email delivery failed'), { reason: delivery.failureType, provider: delivery.provider });
        }
        return ok({ message: 'If an account exists for that email, a reset link has been sent.' });
      }

      case 'reset-password': {
        const limited = await rateLimit(`reset:${ip}`, 10, 30 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const body = await request.json().catch(() => null);
        const parsed = z.object({ token: z.string().min(10).max(300), password: passwordSchema }).safeParse(body);
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the form and try again.', 422);
        const passwordError = validatePassword(parsed.data.password);
        if (passwordError) return fail(passwordError, 422);
        const row = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(parsed.data.token) } });
        if (!row || row.type !== 'RESET_PASSWORD' || row.usedAt || row.expiresAt < new Date()) {
          return fail('This reset link is invalid or has expired. Request a new one.', 400);
        }
        const passwordHash = await hashPassword(parsed.data.password);
        const target = await prisma.user.findUnique({ where: { id: row.userId }, select: { email: true, name: true, status: true } });
        // A password reset never verifies the email address and never activates a pending account.
        // The customer must still complete email verification with a correct code.
        // Claim the token atomically so two concurrent requests cannot both use the same link.
        const reset = await prisma.$transaction(async (tx) => {
          const claimed = await tx.verificationToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
          if (claimed.count !== 1) return false;
          await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
          await tx.verificationToken.updateMany({ where: { userId: row.userId, type: 'RESET_PASSWORD', usedAt: null }, data: { usedAt: new Date() } });
          await tx.session.deleteMany({ where: { userId: row.userId } });
          await tx.emailOtp.updateMany({ where: { userId: row.userId, consumedAt: null }, data: { consumedAt: new Date() } });
          return true;
        });
        if (!reset) return fail('This reset link is invalid or has expired. Request a new one.', 400);
        await audit({ userId: row.userId, action: 'auth.password_reset', entity: 'User', entityId: row.userId, ip });
        if (target?.email) await enqueueEmail({ to: target.email, content: passwordChangedEmail({ ip }), idempotencyKey: `pwd-reset:${row.id}` });
        return ok({ reset: true });
      }

      case '2fa/setup': {
        const user = await getCurrentUser();
        if (!user) return fail('Sign in first.', 401);
        if (user.twoFactorEnabled) return fail('Two-factor authentication is already enabled. Disable it before setting up a new device.', 409);
        const limited = await rateLimit(`2fa-setup:${user.id}`, 6, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const secret = generateTotpSecret();
        await prisma.user.update({ where: { id: user.id }, data: { twoFactorSecret: encryptSecret(secret) } });
        return ok({ secret, otpauthUrl: otpauthUrl(user.email, secret) });
      }

      case '2fa/enable': {
        const user = await getCurrentUser();
        if (!user) return fail('Sign in first.', 401);
        if (user.twoFactorEnabled) return ok({ enabled: true });
        const body = await request.json().catch(() => null);
        const token = typeof body?.token === 'string' ? body.token : '';
        if (!user.twoFactorSecret) return fail('Start two-factor setup first.', 400);
        let secret: string;
        try {
          secret = decryptSecret(user.twoFactorSecret);
        } catch {
          return fail('Could not read the pending 2FA secret. Start setup again.', 500);
        }
        if (!verifyTotp(secret, token)) return fail('That code is not valid. Check your authenticator app and try again.', 400);
        await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
        await notify(user.id, { title: 'Two-factor authentication enabled', body: 'Your account now requires a 6-digit code at sign-in.', type: 'SUCCESS', link: '/dashboard/security' });
        await audit({ userId: user.id, action: 'auth.2fa_enabled', entity: 'User', entityId: user.id, ip });
        return ok({ enabled: true });
      }

      case '2fa/disable': {
        const user = await getCurrentUser();
        if (!user) return fail('Sign in first.', 401);
        const limited = await rateLimit(`2fa-disable:${user.id}`, 5, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const body = await request.json().catch(() => null);
        const password = typeof body?.password === 'string' ? body.password : '';
        if (!(await verifyPassword(password, user.passwordHash))) return fail('Password is incorrect.', 401);
        await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false, twoFactorSecret: null } });
        await audit({ userId: user.id, action: 'auth.2fa_disabled', entity: 'User', entityId: user.id, ip });
        return ok({ enabled: false });
      }

      default:
        return fail('Unknown authentication action.', 404);
    }
  } catch (error) {
    logError('auth.route_failed', error, { route, ip });
    return fail('Something went wrong. Please try again.', 500);
  }
}
