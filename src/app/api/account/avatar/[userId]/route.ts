import { NextRequest } from 'next/server';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * Serves a stored profile picture. A customer can read their own picture; staff can read any.
 * Bytes are returned with their stored MIME type and nosniff so the browser never treats them as HTML.
 */
export async function GET(_request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  const viewer = await getCurrentUser();
  if (!viewer) return new Response('Unauthorized', { status: 401 });
  const { userId } = await context.params;
  if (viewer.id !== userId && !isStaff(viewer)) return new Response('Forbidden', { status: 403 });

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarData: true, avatarMime: true, avatarUpdatedAt: true },
  });
  const data = target?.avatarData;
  const mime = target?.avatarMime;
  if (!data || !mime || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    return new Response('Not found', { status: 404 });
  }
  const body = new Uint8Array(data);
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Length': String(body.byteLength),
      'Cache-Control': 'private, max-age=60, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}
