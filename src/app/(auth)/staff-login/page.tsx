import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth-forms';
import { canAccessAdmin, getViewer } from '@/lib/auth';

export const metadata: Metadata = { title: 'Administrator sign in' };

export default async function StaffLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer) redirect(canAccessAdmin(viewer) ? '/admin' : '/dashboard');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/admin';
  return <LoginForm next={safeNext} mode="admin" />;
}
