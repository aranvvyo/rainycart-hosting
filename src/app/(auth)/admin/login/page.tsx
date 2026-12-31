import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth-forms';
import { canAccessAdmin, getViewer } from '@/lib/auth';

export const metadata: Metadata = { title: 'Administrator sign in' };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string; registered?: string }> }) {
  const { next, registered } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer) redirect(canAccessAdmin(viewer) ? '/admin' : '/dashboard');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') && next.startsWith('/admin') ? next : '/admin';
  return <LoginForm next={safeNext} mode="admin" registered={registered === '1'} />;
}
