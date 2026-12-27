import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Serves an active product's uploaded image. Returns 404 when no image is set. */
export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const product = await prisma.product.findFirst({
    where: { slug, isActive: true },
    select: { imageData: true, imageMime: true, imageUpdatedAt: true },
  });
  const data = product?.imageData;
  const mime = product?.imageMime;
  if (!data || !mime || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    return new Response('Not found', { status: 404 });
  }
  const body = new Uint8Array(data);
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Length': String(body.byteLength),
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=60',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}
