import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  createSession,
  destroyCurrentSession,
  getCurrentUser,
  hashPassword,
  validatePassword,
  verifyPassword,
  verifyCsrf,
} from '@/lib/auth';
import { decryptSecret, encryptSecret, randomToken, sha256 } from '@/lib/crypto';
import { audit, fail, getClientIp, isSameOrigin, ok, rateLimit, tooMany } from '@/lib/http';
import { canRevealDevToken, emailLayout, sendEmail } from '@/lib/email';
import { CURRENCY_CODES } from '@/lib/constants';
import { generateTotpSecret, otpauthUrl, totpCode, verifyTotp } from '@/lib/totp';
import { notify } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

const emailSchema = z.string().trim().toLowerCase().email().max(200);
const passwordSchema = z.string().min(10).max(200);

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

export async function POST(request: NextRequest, context: { params: Promise<{ action: string[] }> }) {
  const { action } = await context.params;
  const route = action.join('/');
  if (!isSameOrigin(request)) return fail('Cross-site request blocked.', 403);
  const ip = getClientIp(request);

  try {
    switch (route) {
      case 'register': {
        const limited = rateLimit(`register:${ip}`, 8, 60 * 60 * 1000);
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
        const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
        if (existing) return fail('An account with this email already exists.', 409);
        const customerRole = await prisma.role.findUnique({ where: { key: 'CUSTOMER' } });
        if (!customerRole) return fail('Store roles are not initialised. Run the database seed.', 503);
        const passwordHash = await hashPassword(parsed.data.password);
        const user = await prisma.$transaction(async (tx) => {
          const created = await tx.user.create({
            data: {
              name: parsed.data.name,
              email: parsed.data.email,
              passwordHash,
              roleId: customerRole.id,
              currency: (parsed.data.currency as 'USD') ?? 'USD',
              status: 'ACTIVE',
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
        const token = await issueVerificationToken(user.id, 'EMAIL_VERIFY', 24 * 60 * 60 * 1000);
        const link = `${appUrl(request)}/verify-email?token=${token}`;
        await sendEmail({
          to: user.email,
          subject: 'Verify your RainyCart Hosting email',
          html: emailLayout('Confirm your email address', 'Welcome to RainyCart Hosting. Confirm your email so you can place orders and manage servers.', { label: 'Verify email', url: link }),
          text: `Verify your RainyCart email: ${link}`,
        });
        await createSession(user.id, { ip, userAgent: request.headers.get('user-agent') });
        await audit({ userId: user.id, action: 'auth.register', entity: 'User', entityId: user.id, ip });
        return ok({
          user: { id: user.id, name: user.name, email: user.email },
          redirect: '/dashboard',
          devVerificationUrl: canRevealDevToken() ? link : undefined,
        });
      }

      case 'login': {
        const body = await request.json().catch(() => null);
        const parsed = z
          .object({ email: emailSchema, password: z.string().min(1).max(200), token: z.string().trim().optional().nullable() })
          .safeParse(body);
        if (!parsed.success) return fail('Enter your email and password.', 422);
        const limited = rateLimit(`login:${ip}:${parsed.data.email}`, 10, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, include: { role: true } });
        const valid = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false;
        if (!user || !valid) {
          await audit({ userId: user?.id ?? null, action: 'auth.login_failed', entity: 'User', entityId: user?.id ?? null, ip });
          return fail('Email or password is incorrect.', 401);
        }
        if (user.status !== 'ACTIVE') return fail('This account is suspended. Contact support for help.', 403);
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
            return fail('That authentication code is not valid.', 401, { requires2FA: true });
          }
        }
        await createSession(user.id, { ip, userAgent: request.headers.get('user-agent') });
        await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        await audit({ userId: user.id, action: 'auth.login', entity: 'User', entityId: user.id, ip });
        return ok({
          user: { id: user.id, name: user.name, email: user.email, role: user.role.key },
          redirect: user.role.isStaff ? '/admin' : '/dashboard',
        });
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
          prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } }),
        ]);
        await notify(row.userId, { title: 'Email verified', body: 'Your email address is confirmed. You can now place orders.', type: 'SUCCESS', link: '/dashboard' });
        await audit({ userId: row.userId, action: 'auth.email_verified', entity: 'User', entityId: row.userId, ip });
        return ok({ verified: true });
      }

      case 'resend-verification': {
        const user = await getCurrentUser();
        if (!user) return fail('Sign in first.', 401);
        if (user.emailVerifiedAt) return ok({ alreadyVerified: true });
        const limited = rateLimit(`resend-verify:${user.id}`, 3, 15 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const token = await issueVerificationToken(user.id, 'EMAIL_VERIFY', 24 * 60 * 60 * 1000);
        const link = `${appUrl(request)}/verify-email?token=${token}`;
        const delivery = await sendEmail({
          to: user.email,
          subject: 'Verify your RainyCart Hosting email',
          html: emailLayout('Confirm your email address', 'Use the button below to confirm your email address.', { label: 'Verify email', url: link }),
          text: `Verify your RainyCart email: ${link}`,
        });
        return ok({ sent: delivery.delivered, devVerificationUrl: canRevealDevToken() ? link : undefined });
      }

      case 'forgot-password': {
        const limited = rateLimit(`forgot:${ip}`, 5, 30 * 60 * 1000);
        if (!limited.allowed) return tooMany(limited.retryAfter);
        const body = await request.json().catch(() => null);
        const parsed = z.object({ email: emailSchema }).safeParse(body);
        if (!parsed.success) return fail('Enter a valid email address.', 422);
        const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
        let devResetUrl: string | undefined;
        if (user && user.status === 'ACTIVE') {
          const token = await issueVerificationToken(user.id, 'RESET_PASSWORD', 60 * 60 * 1000);
          const link = `${appUrl(request)}/reset-password?token=${token}`;
          await sendEmail({
            to: user.email,
            subject: 'Reset your RainyCart Hosting password',
            html: emailLayout('Reset your password', 'This link expires in 60 minutes. If you did not request a reset, ignore this email.', { label: 'Reset password', url: link }),
            text: `Reset your RainyCart password: ${link}`,
          });
          if (canRevealDevToken()) devResetUrl = link;
        }
        return ok({ message: 'If an account exists for that email, a reset link has been sent.', devResetUrl });
      }

      case 'reset-password': {
        const limited = rateLimit(`reset:${ip}`, 10, 30 * 60 * 1000);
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
        await prisma.$transaction([
          prisma.user.update({ where: { id: row.userId }, data: { passwordHash, emailVerifiedAt: (await prisma.user.findUnique({ where: { id: row.userId } }))?.emailVerifiedAt ?? undefined } }),
          prisma.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
          prisma.session.deleteMany({ where: { userId: row.userId } }),
        ]);
        await audit({ userId: row.userId, action: 'auth.password_reset', entity: 'User', entityId: row.userId, ip });
        return ok({ reset: true });
      }

      case '2fa/setup': {
        const user = await getCurrentUser();
        if (!user) return fail('Sign in first.', 401);
        if (user.twoFactorEnabled) return fail('Two-factor authentication is already enabled. Disable it before setting up a new device.', 409);
        const limited = rateLimit(`2fa-setup:${user.id}`, 6, 15 * 60 * 1000);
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
        const limited = rateLimit(`2fa-disable:${user.id}`, 5, 15 * 60 * 1000);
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
    console.error(`[auth:${route}]`, error);
    return fail('Something went wrong. Please try again.', 500);
  }
}
