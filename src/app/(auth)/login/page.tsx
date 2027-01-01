import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth-forms';
import { getViewer, isStaff } from '@/lib/auth';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; registered?: string; oauthError?: string }> }) {
  const { next, registered, oauthError } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  if (viewer) redirect(safeNext || (isStaff(viewer) ? '/admin' : '/dashboard'));
  // Customers never bounce into admin pages after sign-in.
  const customerNext = safeNext && !safeNext.startsWith('/admin') && !safeNext.startsWith('/staff') ? safeNext : null;
  return <LoginForm next={customerNext} registered={registered === '1'} oauthError={oauthError ?? null} />;
}
