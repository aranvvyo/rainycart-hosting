import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, status: 'healthy', database: 'reachable', time: new Date().toISOString() });
  } catch {
    return NextResponse.json({ ok: false, status: 'unhealthy', database: 'unreachable' }, { status: 503 });
  }
}
