import type { Metadata } from 'next';
import { VerifyForm } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'Verify email' };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <VerifyForm token={token} />;
}
