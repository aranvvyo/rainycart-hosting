import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminInviteAcceptForm } from '@/components/admin-invite-accept';

export const metadata: Metadata = { title: 'Accept administrator invitation' };

export default async function StaffInvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div>
      <AdminInviteAcceptForm token={token ?? ''} />
      <p className="mt-4 text-center text-xs text-[#8fa9a8]">
        Already have access? <Link href="/staff-login" className="auth-link">Administrator sign in</Link>
      </p>
    </div>
  );
}
