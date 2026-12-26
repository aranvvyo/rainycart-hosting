import 'server-only';
import crypto from 'node:crypto';
import { prisma } from './prisma';
import { sendEmail, canRevealDevToken } from './email';
import { otpEmail } from './email-templates';
import { log } from './logger';

export type OtpPurpose = 'REGISTER' | 'LOGIN' | 'EMAIL_VERIFY';

export class OtpError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'OtpError';
    this.status = status;
  }
}

function envNumber(name: string, fallback: number, min: number, max: number): number {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function otpConfig() {
  return {
    expirySeconds: envNumber('OTP_EXPIRY_SECONDS', 300, 60, 1800),
    resendCooldownSeconds: envNumber('OTP_RESEND_COOLDOWN', 60, 15, 600),
    maxAttempts: envNumber('OTP_MAX_ATTEMPTS', 5, 3, 10),
  };
}

function pepper(): string {
  const configured = process.env.OTP_PEPPER || process.env.ENCRYPTION_KEY;
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new OtpError('Email verification is temporarily unavailable. Please contact support.', 503);
  }
  return 'swappy-local-otp-pepper';
}

export function generateOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** Only a keyed hash of the OTP is stored; the plaintext code exists only in memory and the email. */
export function hashOtp(email: string, purpose: OtpPurpose, code: string): string {
  return crypto.createHmac('sha256', pepper()).update(`${email.toLowerCase()}:${purpose}:${code}`).digest('hex');
}

export function safeCodeEqual(expectedHash: string, actualHash: string): boolean {
  const a = Buffer.from(expectedHash, 'hex');
  const b = Buffer.from(actualHash, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface CreateOtpResult {
  sent: boolean;
  cooldown: boolean;
  retryAfterSeconds: number;
  expiresInSeconds: number;
  devCode?: string;
  providerError?: string;
}

/** Creates a new one-time code, invalidates previous codes for the same email/purpose and emails it. */
export async function createOtpChallenge(input: {
  email: string;
  userId?: string | null;
  purpose: OtpPurpose;
  ip?: string | null;
}): Promise<CreateOtpResult> {
  const email = input.email.trim().toLowerCase();
  const config = otpConfig();
  const now = new Date();
  // Only an active (unconsumed) challenge counts for the resend cooldown. Failed deliveries
  // are consumed immediately, so the customer can retry without waiting.
  const latest = await prisma.emailOtp.findFirst({
    where: { email, purpose: input.purpose, consumedAt: null },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  if (latest) {
    const elapsed = (now.getTime() - latest.createdAt.getTime()) / 1000;
    if (elapsed < config.resendCooldownSeconds) {
      return {
        sent: false,
        cooldown: true,
        retryAfterSeconds: Math.ceil(config.resendCooldownSeconds - elapsed),
        expiresInSeconds: config.expirySeconds,
      };
    }
  }

  const code = generateOtp();
  const codeHash = hashOtp(email, input.purpose, code);
  const expiresAt = new Date(now.getTime() + config.expirySeconds * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.emailOtp.updateMany({
      where: { email, purpose: input.purpose, consumedAt: null },
      data: { consumedAt: now },
    });
    await tx.emailOtp.create({
      data: {
        userId: input.userId ?? null,
        email,
        purpose: input.purpose,
        codeHash,
        expiresAt,
        maxAttempts: config.maxAttempts,
        ip: input.ip ?? null,
      },
    });
  });

  const mail = otpEmail({ code, purpose: input.purpose, expiresInSeconds: config.expirySeconds });
  const delivery = await sendEmail({ to: email, subject: mail.subject, html: mail.html, text: mail.text });
  const devFallback = canRevealDevToken();
  if (delivery.delivered) {
    log('info', 'otp.sent', { purpose: input.purpose, userId: input.userId ?? undefined, provider: delivery.provider, messageId: delivery.id });
  } else if (devFallback) {
    // Development only: no provider is configured, so the code is returned to the local UI.
    log('info', 'otp.dev_fallback', { purpose: input.purpose, userId: input.userId ?? undefined });
  } else {
    // Delivery was not confirmed, so invalidate the code and clear the cooldown. A code that
    // never reached the customer must not stay usable or block a retry.
    await prisma.emailOtp.updateMany({ where: { email, purpose: input.purpose, codeHash, consumedAt: null }, data: { consumedAt: new Date() } }).catch(() => null);
    log('warn', 'otp.not_delivered', {
      purpose: input.purpose,
      userId: input.userId ?? undefined,
      provider: delivery.provider,
      reason: delivery.failureType,
      httpStatus: delivery.httpStatus,
    });
  }
  return {
    sent: delivery.delivered,
    cooldown: false,
    retryAfterSeconds: config.resendCooldownSeconds,
    expiresInSeconds: config.expirySeconds,
    devCode: canRevealDevToken() ? code : undefined,
    providerError: delivery.delivered ? undefined : delivery.error,
  };
}

export type VerifyOtpResult =
  | { ok: true; userId: string | null; email: string; challengeId: string }
  | { ok: false; error: string; attemptsLeft?: number };

/**
 * Verifies and consumes an OTP inside a transaction with a row lock.
 * Expired, already-used, over-attempt and replayed codes are rejected.
 */
export async function verifyOtpChallenge(input: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<VerifyOtpResult> {
  const email = input.email.trim().toLowerCase();
  const code = input.code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return { ok: false, error: 'Enter the 6-digit code from your email.' };

  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "EmailOtp"
      WHERE email = ${email} AND purpose = ${input.purpose} AND "consumedAt" IS NULL
      ORDER BY "createdAt" DESC
      LIMIT 1
      FOR UPDATE`;
    if (rows.length === 0) return { ok: false, error: 'This code is invalid or has already been used. Request a new code.' };
    const challenge = await tx.emailOtp.findUnique({ where: { id: rows[0].id } });
    if (!challenge) return { ok: false, error: 'This code is invalid or has already been used. Request a new code.' };
    const now = new Date();
    if (challenge.attempts >= challenge.maxAttempts) {
      return { ok: false, error: 'Too many incorrect attempts. Request a new code.' };
    }
    if (challenge.expiresAt <= now || challenge.consumedAt) {
      return { ok: false, error: 'This code has expired or was already used. Request a new code.' };
    }
    const actual = hashOtp(email, input.purpose, code);
    if (!safeCodeEqual(challenge.codeHash, actual)) {
      const nextAttempts = challenge.attempts + 1;
      const exhausted = nextAttempts >= challenge.maxAttempts;
      await tx.emailOtp.update({
        where: { id: challenge.id },
        data: { attempts: nextAttempts, ...(exhausted ? { consumedAt: now } : {}) },
      });
      return {
        ok: false,
        error: exhausted ? 'Too many incorrect attempts. Request a new code.' : 'That code is not correct. Check your email and try again.',
        attemptsLeft: Math.max(0, challenge.maxAttempts - nextAttempts),
      };
    }
    await tx.emailOtp.update({
      where: { id: challenge.id },
      data: { attempts: challenge.attempts + 1, consumedAt: now },
    });
    return { ok: true, userId: challenge.userId, email, challengeId: challenge.id };
  });
}

export async function cleanupExpiredOtps(): Promise<number> {
  const result = await prisma.emailOtp.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  return result.count;
}
