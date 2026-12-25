import type { Metadata } from 'next';
import { ResetForm } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'Reset password' };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <ResetForm token={token} />;
}
