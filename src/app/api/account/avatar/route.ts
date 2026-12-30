import { NextRequest } from 'next/server';
import { getCurrentUser, verifyCsrf } from '@/lib/auth';
import { audit, fail, getClientIp, ok, rateLimit, tooMany } from '@/lib/http';
import { MAX_IMAGE_BYTES, validateImageBytes } from '@/lib/media';
import { sanitizeImageBytes } from '@/lib/image-sanitize';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Upload or replace the signed-in customer's profile picture. Only real JPEG/PNG/WebP bytes are stored. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  const limited = await rateLimit(`avatar:${user.id}`, 10, 10 * 60 * 1000);
  if (!limited.allowed) return tooMany(limited.retryAfter);

  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get('file');
    if (value instanceof File) file = value;
  } catch {
    return fail('Send the picture as a file upload.', 400);
  }
  if (!file) return fail('Choose an image file first.', 422);
  if (file.size > MAX_IMAGE_BYTES) return fail('Images must be 2 MB or smaller.', 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateImageBytes(bytes);
  if (!check.ok || !check.mime) return fail(check.error ?? 'Only JPEG, PNG and WebP images are accepted.', 422);

  const clean = await sanitizeImageBytes(bytes, check.mime);
  const updatedAt = new Date();
  await prisma.user.update({
    where: { id: user.id },
    data: { avatarData: Buffer.from(clean.bytes), avatarMime: check.mime, avatarUpdatedAt: updatedAt },
  });
  await audit({ userId: user.id, action: 'account.avatar_updated', entity: 'User', entityId: user.id, metadata: { mime: check.mime, bytes: bytes.length }, ip: getClientIp(request) });
  return ok({ avatarUrl: `/api/account/avatar/${user.id}?v=${updatedAt.getTime()}`, updatedAt: updatedAt.toISOString() });
}

/** Remove the signed-in customer's profile picture. */
export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail('Sign in first.', 401);
  if (!verifyCsrf(request)) return fail('Cross-site request blocked.', 403);
  await prisma.user.update({
    where: { id: user.id },
    data: { avatarData: null, avatarMime: null, avatarUpdatedAt: null },
  });
  await audit({ userId: user.id, action: 'account.avatar_removed', entity: 'User', entityId: user.id, ip: getClientIp(request) });
  return ok({ removed: true });
}
