import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/auth-forms';
import { getViewer, isStaff } from '@/lib/auth';

export const metadata: Metadata = { title: 'Create account' };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; next?: string }>;
}) {
  const { ref, next } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer) redirect(isStaff(viewer) ? '/admin' : '/dashboard');
  return <RegisterForm referralCode={ref} next={next} />;
}
