import { redirect } from 'next/navigation';

/** Compatibility alias for old links. /signup is the canonical customer registration page. */
export default async function RegisterAliasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') query.set(key, value);
  }
  const suffix = query.toString();
  redirect(suffix ? `/signup?${suffix}` : '/signup');
}
