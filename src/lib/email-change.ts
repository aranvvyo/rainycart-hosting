import 'server-only';
import { prisma } from './prisma';
import { createOtpChallenge, verifyOtpChallenge } from './otp';
import { sendEmail } from './email';
import { emailChangedEmail, emailChangeRequestedEmail } from './email-templates';
import { logError } from './logger';

export interface EmailChangeUser {
  id: string;
  email: string;
  name: string;
}

export interface StartEmailChangeResult {
  ok: boolean;
  status: number;
  error?: string;
  message?: string;
  retryAfterSeconds?: number;
  pendingEmail?: string;
}

/**
 * Starts an email change: sends a 6-digit code to the NEW address, keeps the old email active,
 * and sends a notice to the OLD address. Only a hash of the code is stored.
 */
export async function startEmailChange(input: {
  user: EmailChangeUser;
  newEmail: string;
  ip?: string | null;
}): Promise<StartEmailChangeResult> {
  const newEmail = input.newEmail.trim().toLowerCase();
  if (newEmail === input.user.email.toLowerCase()) {
    return { ok: false, status: 422, error: 'This is already your email address.' };
  }
  const taken = await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } });
  if (taken && taken.id !== input.user.id) {
    return { ok: false, status: 409, error: 'That email address cannot be used. Choose another address.' };
  }

  const otp = await createOtpChallenge({ email: newEmail, userId: input.user.id, purpose: 'EMAIL_CHANGE', ip: input.ip });
  if (otp.cooldown) {
    return {
      ok: false,
      status: 429,
      error: `Please wait ${otp.retryAfterSeconds} seconds before requesting another code.`,
      retryAfterSeconds: otp.retryAfterSeconds,
    };
  }
  if (!otp.sent) {
    return { ok: false, status: 502, error: 'We could not send your verification code right now. Please try again shortly.' };
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({ where: { id: input.user.id }, data: { pendingEmail: newEmail, pendingEmailRequestedAt: now } }),
    prisma.verificationToken.updateMany({ where: { userId: input.user.id, type: 'EMAIL_CHANGE', usedAt: null }, data: { usedAt: now } }),
  ]);

  const notice = emailChangeRequestedEmail({ name: input.user.name, newEmail });
  const delivery = await sendEmail({ to: input.user.email, subject: notice.subject, html: notice.html, text: notice.text });
  if (!delivery.delivered) {
    logError('account.email_change_notice_not_delivered', new Error(delivery.error ?? 'Email delivery failed'), {
      reason: delivery.failureType,
      provider: delivery.provider,
    });
  }

  return {
    ok: true,
    status: 200,
    pendingEmail: newEmail,
    message: `We sent a 6-digit code to ${newEmail}. Enter it to confirm the change. Your current email stays active until then.`,
  };
}

export interface ConfirmEmailChangeResult {
  ok: boolean;
  status: number;
  error?: string;
  attemptsLeft?: number;
  email?: string;
  message?: string;
}

/**
 * Confirms an email change with the 6-digit code sent to the NEW address.
 * On success the email is updated, other sessions are revoked, and the OLD address is notified.
 */
export async function confirmEmailChange(input: {
  user: EmailChangeUser;
  newEmail: string;
  code: string;
  ip?: string | null;
  currentSessionTokenHash?: string | null;
}): Promise<ConfirmEmailChangeResult> {
  const newEmail = input.newEmail.trim().toLowerCase();
  const fresh = await prisma.user.findUnique({
    where: { id: input.user.id },
    select: { id: true, email: true, name: true, pendingEmail: true },
  });
  if (!fresh) return { ok: false, status: 401, error: 'Sign in first.' };
  if (!fresh.pendingEmail || fresh.pendingEmail.toLowerCase() !== newEmail) {
    return { ok: false, status: 400, error: 'Start the email change again from your account settings.' };
  }

  const verified = await verifyOtpChallenge({ email: newEmail, purpose: 'EMAIL_CHANGE', code: input.code });
  if (!verified.ok) {
    return {
      ok: false,
      status: 400,
      error: verified.error,
      ...(verified.attemptsLeft !== undefined ? { attemptsLeft: verified.attemptsLeft } : {}),
    };
  }
  if (verified.userId !== input.user.id) {
    return { ok: false, status: 400, error: 'This code is invalid or has already been used. Request a new code.' };
  }

  const taken = await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } });
  if (taken && taken.id !== input.user.id) {
    return { ok: false, status: 409, error: 'That email address cannot be used. Choose another address.' };
  }

  const now = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: input.user.id },
        data: { email: newEmail, emailVerifiedAt: now, pendingEmail: null, pendingEmailRequestedAt: null },
      });
      await tx.session.deleteMany({
        where: {
          userId: input.user.id,
          ...(input.currentSessionTokenHash ? { tokenHash: { not: input.currentSessionTokenHash } } : {}),
        },
      });
      await tx.emailOtp.updateMany({
        where: { userId: input.user.id, purpose: 'EMAIL_CHANGE', consumedAt: null },
        data: { consumedAt: now },
      });
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002') {
      return { ok: false, status: 409, error: 'That email address cannot be used. Choose another address.' };
    }
    throw error;
  }

  const oldEmail = fresh.email;
  const notice = emailChangedEmail({ name: fresh.name, oldEmail, newEmail });
  const delivery = await sendEmail({ to: oldEmail, subject: notice.subject, html: notice.html, text: notice.text });
  if (!delivery.delivered) {
    logError('account.email_changed_notice_not_delivered', new Error(delivery.error ?? 'Email delivery failed'), {
      reason: delivery.failureType,
      provider: delivery.provider,
    });
  }

  return { ok: true, status: 200, email: newEmail, message: 'Your email address was updated and verified. Other sessions were signed out.' };
}
