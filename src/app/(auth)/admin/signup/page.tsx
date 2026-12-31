import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AdminSignupForm } from '@/components/auth-forms';
import { AdminInviteAcceptForm } from '@/components/admin-invite-accept';
import { adminBootstrapAvailable } from '@/lib/admin-bootstrap';
import { canAccessAdmin, getViewer } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Administrator sign up' };

export default async function AdminSignupPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer && canAccessAdmin(viewer)) redirect('/admin');
  if (token) {
    return (
      <div>
        <AdminInviteAcceptForm token={token} />
        <p className="mt-4 text-center text-xs text-muted">
          Already have access? <Link href="/admin/login" className="auth-link">Administrator sign in</Link>
        </p>
      </div>
    );
  }
  const available = await adminBootstrapAvailable(prisma).catch(() => false);
  return <AdminSignupForm available={available} />;
}
