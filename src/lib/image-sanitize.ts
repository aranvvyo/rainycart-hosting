import 'server-only';

/**
 * Re-encodes an already validated image through sharp. Re-encoding strips EXIF and other
 * metadata (including GPS location). When sharp is not installed the validated original
 * bytes are returned unchanged; callers keep the magic-byte check as the safety barrier.
 */
export async function sanitizeImageBytes(bytes: Uint8Array, mime: string): Promise<{ bytes: Uint8Array; mime: string; reencoded: boolean }> {
  try {
    const mod = (await import('sharp')) as unknown as { default?: typeof import('sharp') } & typeof import('sharp');
    const sharp = mod.default ?? mod;
    const pipeline = sharp(Buffer.from(bytes), { failOn: 'error' }).rotate();
    const output =
      mime === 'image/png'
        ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
        : mime === 'image/webp'
          ? await pipeline.webp({ quality: 82 }).toBuffer()
          : await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    return { bytes: new Uint8Array(output), mime, reencoded: true };
  } catch {
    return { bytes, mime, reencoded: false };
  }
}
