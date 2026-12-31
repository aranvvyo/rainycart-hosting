import { redirect } from 'next/navigation';

/** Compatibility alias for old links. /staff/login is the canonical staff sign-in page. */
export default async function StaffLoginAliasPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const suffix = next ? `?next=${encodeURIComponent(next)}` : '';
  redirect(`/staff/login${suffix}`);
}
