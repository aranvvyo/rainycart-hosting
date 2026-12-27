import type { Metadata } from 'next';
import { EmailChangeVerify } from '@/components/email-change-verify';

export const metadata: Metadata = { title: 'Confirm email change' };

export default async function VerifyEmailChangePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <EmailChangeVerify token={token} />;
}
