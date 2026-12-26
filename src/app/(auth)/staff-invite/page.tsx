import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { AdminInviteAcceptForm } from '@/components/admin-invite-accept';

export const metadata: Metadata = { title: 'Accept administrator invitation' };

export default async function StaffInvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div>
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-brand/25 bg-brand-soft px-3.5 py-2.5 text-xs font-bold text-brand">
        <ShieldCheck className="h-4 w-4" /> Swappy Hosting · administrator invitation
      </div>
      <AdminInviteAcceptForm token={token ?? ''} />
      <p className="mt-4 text-center text-xs text-muted">
        Already have access? <Link href="/staff-login" className="font-bold text-brand underline-offset-2 hover:underline">Administrator sign in</Link>
      </p>
    </div>
  );
}
