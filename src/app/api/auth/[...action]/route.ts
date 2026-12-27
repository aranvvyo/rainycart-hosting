import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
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
import { canRevealDevToken, sendEmail } from '@/lib/email';
import { newLoginEmail, passwordChangedEmail, passwordResetEmail, welcomeEmail } from '@/lib/email-templates';
import { enqueueEmail } from '@/lib/email-queue';
import { createOtpChallenge, otpConfig, verifyOtpChallenge, type OtpPurpose } from '@/lib/otp';
import { evaluateFallback, readFallbackConfig } from '@/lib/otp-fallback';
import { signupEmailVerificationEnabled } from '@/lib/signup-verification';
import { CURRENCY_CODES } from '@/lib/constants';
import { generateTotpSecret, otpauthUrl, totpCode, verifyTotp } from '@/lib/totp';
import { notify } from '@/lib/notifications';
import { recordLoginEvent } from '@/lib/admin-team';
import { log, logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const emailSchema = z.string().trim().toLowerCase().email().max(200);
const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
const purposeSchema = z.enum(['REGISTER', 'LOGIN', 'EMAIL_VERIFY']);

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
    // False when the provider rejected or could not deliver the email. The client must not
    // present the code step as if a code is on its way.
    sent: result.sent,
    expiresInSeconds: result.expiresInSeconds,
    cooldown: result.cooldown,
    retryAfterSeconds: result.retryAfterSeconds,
    ...(result.devCode ? { devOtp: result.devCode } : {}),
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
            acceptTerms: z.boolean().refine((value) => value === true, { message: 'Please accept the Terms and Privacy Policy to continue.' }),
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
          // No code is issued and no account fields are changed here. Without a session the
          // dashboard redirects to sign-in, so an existing account simply lands on the login page.
          return ok({ email: parsed.data.email, registered: true, redirect: '/dashboard' });
        }
        if (existing) {
          // Do not reveal whether an account exists. Only an unverified pending account with the
          // same password can resume registration; verified accounts must sign in or reset password.
          if (existing.status === 'PENDING' && !existing.emailVerifiedAt && (await verifyPassword(parsed.data.password, existing.passwordHash))) {
            const otp = await createOtpChallenge({ email: existing.email, userId: existing.id, purpose: 'REGISTER', ip });
            return ok({ email: existing.email, ...otpResponse(otp) });
          }
          return ok({ email: parsed.data.email, otpRequired: true, expiresInSeconds: otpConfig().expirySeconds, cooldown: false, retryAfterSeconds: 0 });
        }

        const customerRole = await prisma.role.findUnique({ where: { key: 'CUSTOMER' } });
        if (!customerRole) {
          // Operator detail goes to logs only. Customers see a neutral message.
          logError('auth.register.missing_customer_role', new Error('CUSTOMER role row not found'), { hint: 'run npm run db:init-roles -- --apply' });
          return fail('Sign-up is temporarily unavailable while account setup finishes. Please try again shortly or contact support.', 503);
        }
        const passwordHash = await hashPassword(parsed.data.password);
        const user = await prisma.$transaction(async (tx) => {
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
        if (parsed.data.referralCode) {
          const affiliate = await prisma.affiliate.findFirst({
            where: { referralCode: parsed.data.referralCode.toUpperCase(), status: 'ACTIVE' },
          });
          if (affiliate && affiliate.userId !== user.id) {
            await prisma.referral.create({ data: { affiliateId: affiliate.id, referredUserId: user.id } }).catch(() => null);
          }
        }
        if (!verificationRequired) {
          // Direct sign-in. emailVerifiedAt stays null, so orders, wallet actions and applications
          // remain blocked until the email is actually verified. Login OTP still applies at every later sign-in.
          await createSession(user.id, { ip, userAgent: request.headers.get('user-agent') });
          await audit({ userId: user.id, action: 'auth.register_unverified', entity: 'User', entityId: user.id, ip });
          await notify(user.id, { title: 'Welcome to Swappy', body: 'Your account is ready. Verify your email from your profile to unlock orders and wallet actions.', type: 'SUCCESS', link: '/dashboard' });
          return ok({ email: user.email, registered: true, redirect: '/dashboard' });
        }
        const otp = await createOtpChallenge({ email: user.email, userId: user.id, purpose: 'REGISTER', ip });
        await audit({ userId: user.id, action: 'auth.register_pending', entity: 'User', entityId: user.id, ip });
        return ok({ email: user.email, ...otpResponse(otp) });
      }

      case 'verify-otp': {
        const limited = await rateLimit(`verify-otp:${ip}`, 20, 10 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const parsed = z
          .object({
            email: emailSchema,
            code: z.string().trim().min(4).max(10),
            purpose: purposeSchema,
            password: z.string().min(1).max(200).optional(),
          })
          .safeParse(await request.json().catch(() => null));
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Enter the 6-digit code from your email.', 422);
        const purpose = parsed.data.purpose as OtpPurpose;

        // Temporary fallback for the single configured customer account (see otp-fallback.ts).
        // It needs the account password as well as the code, and it never applies to staff.
        const fallbackConfig = readFallbackConfig();
        let usedFallback = false;
        if (fallbackConfig && parsed.data.email === fallbackConfig.email) {
          const attempt = await rateLimit(`otp-fallback:${fallbackConfig.email}`, 5, 15 * 60 * 1000);
          if (!attempt.allowed) return tooMany(attempt.retryAfter);
          const candidate = await prisma.user.findUnique({ where: { email: parsed.data.email }, include: { role: true } });
          const passwordOk =
            !!candidate && !!parsed.data.password && (await verifyPassword(parsed.data.password, candidate.passwordHash));
          const decision = evaluateFallback({
            config: fallbackConfig,
            requestEmail: parsed.data.email,
            code: parsed.data.code,
            now: new Date(),
            user: candidate ? { email: candidate.email, isStaff: candidate.role.isStaff, status: candidate.status } : null,
            passwordOk,
          });
          usedFallback = decision.allowed;
          if (!usedFallback) {
            await audit({ userId: candidate?.id ?? null, action: 'auth.otp_fallback_rejected', entity: 'User', entityId: candidate?.id ?? null, ip, metadata: { reason: decision.reason } });
          }
        }

        if (!usedFallback) {
          const verified = await verifyOtpChallenge({ email: parsed.data.email, purpose, code: parsed.data.code });
          if (!verified.ok) {
            return fail(verified.error, 400, verified.attemptsLeft !== undefined ? { attemptsLeft: verified.attemptsLeft } : undefined);
          }
        }
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, include: { role: true } });
        if (!user) return fail('This code is no longer valid. Request a new code.', 400);
        if (user.status === 'SUSPENDED') return fail('This account is suspended. Contact support for help.', 403);
        if (usedFallback) {
          await audit({ userId: user.id, action: 'auth.otp_fallback_used', entity: 'User', entityId: user.id, ip, metadata: { purpose } });
        }

        const now = new Date();
        if (purpose === 'EMAIL_VERIFY') {
          await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: user.emailVerifiedAt ?? now, ...(user.status === 'PENDING' ? { status: 'ACTIVE' } : {}) } });
          await notify(user.id, { title: 'Email verified', body: 'Your email address is confirmed. You can now place orders.', type: 'SUCCESS', link: '/dashboard' });
          await audit({ userId: user.id, action: 'auth.email_verified', entity: 'User', entityId: user.id, ip });
          return ok({ verified: true, redirect: '/dashboard' });
        }
        if (purpose === 'LOGIN' && user.status === 'PENDING') {
          // A pending account can complete sign-in only after proving control of the email.
          await prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE', emailVerifiedAt: user.emailVerifiedAt ?? now, lastLoginAt: now } });
        } else {
          await prisma.user.update({
            where: { id: user.id },
            data: { emailVerifiedAt: user.emailVerifiedAt ?? now, lastLoginAt: now, ...(purpose === 'REGISTER' && user.status === 'PENDING' ? { status: 'ACTIVE' } : {}) },
          });
        }
        await createSession(user.id, { ip, userAgent: request.headers.get('user-agent') });
        await recordLoginEvent({ userId: user.id, email: user.email, actor: user.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: true, reason: purpose === 'LOGIN' ? 'password_plus_otp' : 'otp', ip, userAgent: request.headers.get('user-agent') });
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
        const parsed = z
          .object({ email: emailSchema, purpose: z.enum(['REGISTER', 'LOGIN']) })
          .safeParse(await request.json().catch(() => null));
        if (!parsed.success) return fail('Enter a valid email address.', 422);
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
        if (!user || user.status === 'SUSPENDED') {
          // Same shape as the normal cooldown response to prevent account enumeration.
          return ok({ otpRequired: true, expiresInSeconds: otpConfig().expirySeconds, cooldown: true, retryAfterSeconds: otpConfig().resendCooldownSeconds });
        }
        const purpose = parsed.data.purpose as OtpPurpose;
        if (purpose === 'REGISTER' && (user.emailVerifiedAt || user.status === 'ACTIVE')) {
          return ok({ otpRequired: true, expiresInSeconds: otpConfig().expirySeconds, cooldown: true, retryAfterSeconds: otpConfig().resendCooldownSeconds });
        }
        const otp = await createOtpChallenge({ email: user.email, userId: user.id, purpose, ip });
        return ok({ email: user.email, ...otpResponse(otp), sent: otp.sent });
      }

      case 'login': {
        const body = await request.json().catch(() => null);
        const parsed = z
          .object({ email: emailSchema, password: z.string().min(1).max(200), token: z.string().trim().optional().nullable() })
          .safeParse(body);
        if (!parsed.success) return fail('Enter your email and password.', 422);
        const limited = await rateLimit(`login:${ip}:${parsed.data.email}`, 10, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, include: { role: true } });
        const valid = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false;
        if (!user || !valid) {
          await audit({ userId: user?.id ?? null, action: 'auth.login_failed', entity: 'User', entityId: user?.id ?? null, ip });
          await recordLoginEvent({ userId: user?.id ?? null, email: parsed.data.email, actor: user?.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: false, reason: 'invalid_credentials', ip, userAgent: request.headers.get('user-agent') });
          return fail('Email or password is incorrect.', 401);
        }
        if (user.status === 'SUSPENDED') return fail('This account is suspended. Contact support for help.', 403);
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
            await recordLoginEvent({ userId: user.id, email: user.email, actor: user.role.isStaff ? 'ADMIN' : 'CUSTOMER', success: false, reason: 'invalid_2fa', ip, userAgent: request.headers.get('user-agent') });
            return fail('That authentication code is not valid.', 401, { requires2FA: true });
          }
        }
        // Upgrade legacy bcrypt hashes to Argon2id after a successful password check.
        if (passwordNeedsRehash(user.passwordHash)) {
          await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data.password) } }).catch(() => null);
        }
        const otp = await createOtpChallenge({ email: user.email, userId: user.id, purpose: 'LOGIN', ip });
        return ok({ email: user.email, userId: user.id, ...otpResponse(otp) });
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
        await prisma.$transaction([
          prisma.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
          prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date(), ...(await prisma.user.findUnique({ where: { id: row.userId }, select: { status: true } }))?.status === 'PENDING' ? { status: 'ACTIVE' } : {} } }),
        ]);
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
        return ok({ email: user.email, sent: otp.sent, cooldown: otp.cooldown, retryAfterSeconds: otp.retryAfterSeconds, devOtp: otp.devCode });
      }

      case 'forgot-password': {
        const limited = await rateLimit(`forgot:${ip}`, 5, 30 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const body = await request.json().catch(() => null);
        const parsed = z.object({ email: emailSchema }).safeParse(body);
        if (!parsed.success) return fail('Enter a valid email address.', 422);
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
        let devResetUrl: string | undefined;
        if (user && user.status !== 'SUSPENDED') {
          const token = await issueVerificationToken(user.id, 'RESET_PASSWORD', 60 * 60 * 1000);
          const link = `${appUrl(request)}/reset-password?token=${token}`;
          const mail = passwordResetEmail(link);
          const delivery = await sendEmail({ to: user.email, subject: mail.subject, html: mail.html, text: mail.text });
          // The reset link itself is never logged. The response stays identical so accounts are not revealed.
          if (!delivery.delivered) log('warn', 'auth.reset_email_not_delivered', { provider: delivery.provider, reason: delivery.error });
          if (canRevealDevToken()) devResetUrl = link;
        }
        return ok({ message: 'If an account exists for that email, a reset link has been sent.', devResetUrl });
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
        const target = await prisma.user.findUnique({ where: { id: row.userId }, select: { email: true, name: true, emailVerifiedAt: true, status: true } });
        await prisma.$transaction([
          prisma.user.update({ where: { id: row.userId }, data: { passwordHash, ...(target && !target.emailVerifiedAt ? { emailVerifiedAt: new Date() } : {}), ...(target?.status === 'PENDING' ? { status: 'ACTIVE' } : {}) } }),
          prisma.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
          prisma.session.deleteMany({ where: { userId: row.userId } }),
          prisma.emailOtp.updateMany({ where: { userId: row.userId, consumedAt: null }, data: { consumedAt: new Date() } }),
        ]);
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
        return ok({ secret, otpauthUrl: otpauthUrl(user.email, secret), currentCodePreview: canRevealDevToken() ? totpCode(secret) : undefined });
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
