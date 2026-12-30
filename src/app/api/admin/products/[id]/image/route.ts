import { NextRequest } from 'next/server';
import { can, getCurrentUser, verifyCsrf } from '@/lib/auth';
import { invalidateCatalogCache } from '@/lib/catalog';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { MAX_IMAGE_BYTES, validateImageBytes } from '@/lib/media';
import { sanitizeImageBytes } from '@/lib/image-sanitize';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Upload or replace one product image. Requires products.manage and validated image bytes. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!can(user, 'products.manage')) return fail('You do not have permission for this action.', 403);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`product-image:${user.id}`, 30, 10 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);
  const { id } = await context.params;
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, slug: true } });
  if (!product) return fail('Product not found.', 404);

  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get('file');
    if (value instanceof File) file = value;
  } catch {
    return fail('Send the image as a file upload.', 400);
  }
  if (!file) return fail('Choose an image file first.', 422);
  if (file.size > MAX_IMAGE_BYTES) return fail('Images must be 2 MB or smaller.', 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateImageBytes(bytes);
  if (!check.ok || !check.mime) return fail(check.error ?? 'Only JPEG, PNG and WebP images are accepted.', 422);

  const clean = await sanitizeImageBytes(bytes, check.mime);
  const updatedAt = new Date();
  await prisma.product.update({
    where: { id },
    data: { imageData: Buffer.from(clean.bytes), imageMime: check.mime, imageUpdatedAt: updatedAt },
  });
  await invalidateCatalogCache();
  await audit({ userId: user.id, action: 'product.image_updated', entity: 'Product', entityId: id, metadata: { mime: check.mime, bytes: bytes.length }, ip: getClientIp(request) });
  return ok({ imageUrl: `/api/products/${product.slug}/image?v=${updatedAt.getTime()}`, updatedAt: updatedAt.toISOString() });
}

/** Remove one product image. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!can(user, 'products.manage')) return fail('You do not have permission for this action.', 403);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const { id } = await context.params;
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true } });
  if (!product) return fail('Product not found.', 404);
  await prisma.product.update({ where: { id }, data: { imageData: null, imageMime: null, imageUpdatedAt: null } });
  await invalidateCatalogCache();
  await audit({ userId: user.id, action: 'product.image_removed', entity: 'Product', entityId: id, ip: getClientIp(request) });
  return ok({ removed: true });
}
