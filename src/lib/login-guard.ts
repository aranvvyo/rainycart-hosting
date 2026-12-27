import 'server-only';
import { prisma } from './prisma';

/** Temporary account lockout: 5 failed password attempts in 15 minutes block sign-in for that email. */
export const LOGIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCKOUT_MAX_FAILURES = 5;

/**
 * Returns seconds until the account may try again, or null when it is not locked.
 * A successful sign-in after old failures resets the failure count.
 */
export async function loginLockoutRetryAfter(email: string, now: Date = new Date()): Promise<number | null> {
  const since = new Date(now.getTime() - LOGIN_LOCKOUT_WINDOW_MS);
  const lastSuccess = await prisma.loginEvent.findFirst({
    where: { email, success: true },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const failures = await prisma.loginEvent.findMany({
    where: {
      email,
      success: false,
      createdAt: { gte: since, ...(lastSuccess && lastSuccess.createdAt > since ? { gt: lastSuccess.createdAt } : {}) },
    },
    orderBy: { createdAt: 'desc' },
    take: LOGIN_LOCKOUT_MAX_FAILURES,
    select: { createdAt: true },
  });
  if (failures.length < LOGIN_LOCKOUT_MAX_FAILURES) return null;
  const unlockAt = failures[0].createdAt.getTime() + LOGIN_LOCKOUT_WINDOW_MS;
  return Math.max(1, Math.ceil((unlockAt - now.getTime()) / 1000));
}
