import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth-forms';
import { getViewer, isStaff } from '@/lib/auth';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer) redirect(next && next.startsWith('/') && !next.startsWith('//') ? next : isStaff(viewer) ? '/admin' : '/dashboard');
  return <LoginForm next={next} />;
}
