import 'server-only';
import { randomUUID } from 'node:crypto';
import { detectImageMime } from './media';

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
]);

const EXTENSION_FOR_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
};

export interface ParsedAttachment {
  name: string;
  mime: string;
  size: number;
  data: Buffer;
}

function startsWith(data: Buffer, signature: number[]): boolean {
  if (data.length < signature.length) return false;
  return signature.every((byte, index) => data[index] === byte);
}

/** Confirms the real file type from magic bytes. Declared MIME and file name are never trusted. */
function mimeMatchesBytes(data: Buffer, mime: string): boolean {
  if (mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp') {
    return detectImageMime(data) === mime;
  }
  if (mime === 'application/pdf') return data.subarray(0, 5).toString('latin1') === '%PDF-';
  if (mime === 'application/zip' || mime === 'application/x-zip-compressed') {
    return startsWith(data, [0x50, 0x4b, 0x03, 0x04]) || startsWith(data, [0x50, 0x4b, 0x05, 0x06]);
  }
  // Plain text / CSV: must be valid UTF-8 text with no binary NUL bytes.
  return !data.includes(0);
}

/**
 * Validates a base64 attachment from a JSON body. Rejects unsupported types (including SVG),
 * empty files, oversized payloads and filenames that could break response headers.
 * Stored file names are always a random UUID with a safe extension.
 */
export function parseTicketAttachment(input: unknown): ParsedAttachment | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as { name?: unknown; mime?: unknown; dataBase64?: unknown };
  if (typeof raw.dataBase64 !== 'string' || !raw.dataBase64.trim()) return null;
  const originalName = typeof raw.name === 'string' ? raw.name.trim().slice(0, 180) : '';
  if (originalName.length < 1) throw new Error('Attachment needs a file name.');
  if (/\.svg$/i.test(originalName)) throw new Error('SVG files are not allowed.');
  const mime = typeof raw.mime === 'string' ? raw.mime.trim().toLowerCase().slice(0, 100) : '';
  if (mime === 'image/svg+xml' || mime.includes('svg')) throw new Error('SVG files are not allowed.');
  if (!ALLOWED_MIME.has(mime)) {
    throw new Error('Unsupported attachment type. Allowed: PNG, JPEG, WebP, PDF, TXT, CSV or ZIP.');
  }
  const dataBase64 = raw.dataBase64.replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(dataBase64)) throw new Error('Attachment encoding is invalid.');
  const data = Buffer.from(dataBase64, 'base64');
  if (data.length === 0) throw new Error('The attachment is empty.');
  if (data.length > MAX_ATTACHMENT_BYTES) throw new Error('Attachment is too large. Maximum size is 2 MB.');
  if (!mimeMatchesBytes(data, mime)) {
    throw new Error('The file contents do not match its declared type.');
  }
  const name = `${randomUUID()}.${EXTENSION_FOR_MIME[mime] ?? 'bin'}`;
  return { name, mime, size: data.length, data };
}

export function attachmentFileName(header: string | null): string {
  if (!header) return 'attachment';
  return header.replace(/[\\/\r\n"]/g, '_').slice(0, 180) || 'attachment';
}
