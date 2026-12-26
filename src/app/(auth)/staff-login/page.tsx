import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { LoginForm } from '@/components/auth-forms';
import { getViewer, isStaff } from '@/lib/auth';

export const metadata: Metadata = { title: 'Administrator sign in' };

export default async function StaffLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer) redirect(isStaff(viewer) ? '/admin' : '/dashboard');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/admin';
  return (
    <div>
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-brand/25 bg-brand-soft px-3.5 py-2.5 text-xs font-bold text-brand">
        <ShieldCheck className="h-4 w-4" /> Administrator console · restricted access
      </div>
      <LoginForm next={safeNext} mode="admin" />
    </div>
  );
}
