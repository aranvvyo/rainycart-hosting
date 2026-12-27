import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getCurrentUser, verifyCsrf, verifyPassword } from '@/lib/auth';
import { randomToken, sha256 } from '@/lib/crypto';
import { emailConfigured, emailLayout, sendEmail } from '@/lib/email';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { logError } from '@/lib/logger';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

function appUrl(request: NextRequest): string {
  return (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, '');
}

/** Starts an email-change request. The new address is not used until the link sent to it is opened. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`email-change:${user.id}`, 5, 30 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  const body = await request.json().catch(() => null);
  const parsed = z.object({
    newEmail: z.string().trim().toLowerCase().email().max(200),
    password: z.string().min(1).max(200),
  }).safeParse(body);
  if (!parsed.success) return fail('Enter a valid new email address and your current password.', 422);

  const newEmail = parsed.data.newEmail;
  if (newEmail === user.email.toLowerCase()) return fail('This is already your email address.', 422);
  const existing = await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } });
  if (existing) return fail('That email address is already in use. Sign in with it or choose another address.', 409);
  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) return fail('Your current password is not correct.', 401);

  const token = randomToken(32);
  const now = new Date();
  const ip = getClientIp(request);
  await prisma.$transaction([
    prisma.verificationToken.updateMany({ where: { userId: user.id, type: 'EMAIL_CHANGE', usedAt: null }, data: { usedAt: now } }),
    prisma.user.update({ where: { id: user.id }, data: { pendingEmail: newEmail, pendingEmailRequestedAt: now } }),
    prisma.verificationToken.create({
      data: { userId: user.id, type: 'EMAIL_CHANGE', tokenHash: sha256(token), expiresAt: new Date(now.getTime() + 60 * 60 * 1000) },
    }),
  ]);

  const link = `${appUrl(request)}/verify-email/change?token=${token}`;
  const mail = {
    subject: 'Confirm your new Swappy Hosting email address',
    html: emailLayout(
      'Confirm your new email address',
      `<p>Hello ${user.name},</p><p>We received a request to change the email on your Swappy Hosting account from <strong>${user.email}</strong> to <strong>${newEmail}</strong>.</p><p>This link expires in 60 minutes. Your current email stays active until you confirm.</p>`,
      { label: 'Confirm new email', url: link },
    ),
    text: `Confirm your new email address: ${link} (expires in 60 minutes)`,
  };
  const delivery = await sendEmail({ to: newEmail, ...mail });
  if (!delivery.delivered) {
    logError('account.email_change_not_delivered', new Error(delivery.error ?? 'Email delivery failed'), { reason: delivery.failureType, provider: delivery.provider });
  }
  await audit({ userId: user.id, action: 'account.email_change_requested', entity: 'User', entityId: user.id, metadata: { delivered: delivery.delivered }, ip });

  return ok({
    pendingEmail: newEmail,
    delivered: delivery.delivered,
    message: delivery.delivered
      ? `We sent a confirmation link to ${newEmail}. Your current address stays active until you confirm.`
      : `A confirmation link was created for ${newEmail}, but email delivery is not available right now. Try again later or contact support.`,
    devConfirmUrl: !emailConfigured() && process.env.NODE_ENV !== 'production' ? link : undefined,
  });
}
