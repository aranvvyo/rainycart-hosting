import 'server-only';

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
]);

export interface ParsedAttachment {
  name: string;
  mime: string;
  size: number;
  data: Buffer;
}

/**
 * Validates a base64 attachment from a JSON body. Rejects unsupported types, empty files,
 * oversized payloads and filenames that could break response headers.
 */
export function parseTicketAttachment(input: unknown): ParsedAttachment | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as { name?: unknown; mime?: unknown; dataBase64?: unknown };
  if (typeof raw.dataBase64 !== 'string' || !raw.dataBase64.trim()) return null;
  const name = typeof raw.name === 'string' ? raw.name.replace(/[\\/\r\n"]/g, '_').trim().slice(0, 180) : '';
  if (name.length < 1) throw new Error('Attachment needs a file name.');
  const mime = typeof raw.mime === 'string' ? raw.mime.trim().toLowerCase().slice(0, 100) : '';
  if (!ALLOWED_MIME.has(mime)) {
    throw new Error('Unsupported attachment type. Allowed: PNG, JPEG, WebP, GIF, PDF, TXT, CSV or ZIP.');
  }
  const dataBase64 = raw.dataBase64.replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(dataBase64)) throw new Error('Attachment encoding is invalid.');
  const data = Buffer.from(dataBase64, 'base64');
  if (data.length === 0) throw new Error('The attachment is empty.');
  if (data.length > MAX_ATTACHMENT_BYTES) throw new Error('Attachment is too large. Maximum size is 2 MB.');
  return { name, mime, size: data.length, data };
}

export function attachmentFileName(header: string | null): string {
  if (!header) return 'attachment';
  return header.replace(/[\\/\r\n"]/g, '_').slice(0, 180) || 'attachment';
}
