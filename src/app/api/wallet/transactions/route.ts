import { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { fail, ok, parsePagination } from '@/lib/http';
import { listWalletTransactions } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in to view wallet transactions.', 401);
  const { limit, skip } = parsePagination(request, 50);
  const result = await listWalletTransactions(user.id, { take: limit, skip });
  return ok(result);
}
