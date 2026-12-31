import type { Metadata } from 'next';
import { AuthNoticeCard, StaffSignupForm } from '@/components/auth-forms';
import { can, getViewer } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Staff account setup' };

export default async function StaffSignupPage() {
  const viewer = await getViewer().catch(() => null);
  if (!viewer) {
    return (
      <AuthNoticeCard
        title="Staff Sign Up"
        subtitle="Staff accounts are created by an authorized Super Admin."
        tone="info"
        message="Sign in with a Super Admin account to create a staff invitation. Staff cannot self-register with elevated permissions."
        primaryHref="/staff/login?next=/staff/signup"
        primaryLabel="Staff sign in"
        secondaryHref="/login"
        secondaryLabel="Customer sign in"
      />
    );
  }
  if (viewer.role.key !== 'SUPER_ADMIN' || !can(viewer, 'admins.manage')) {
    return (
      <AuthNoticeCard
        title="Staff Sign Up"
        subtitle="Restricted to authorized administrators."
        tone="error"
        message="Your account does not include permission to create staff accounts. Ask a Super Admin to send the invitation."
        primaryHref="/admin"
        primaryLabel="Back to admin"
        secondaryHref="/dashboard"
        secondaryLabel="Customer dashboard"
      />
    );
  }
  return <StaffSignupForm />;
}
