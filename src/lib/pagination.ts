import { z } from 'zod';

/** Shared pagination helpers with hard maximum page sizes and cursor encoding for large tables. */
export interface PageParams {
  page: number;
  limit: number;
  skip: number;
  cursor: { createdAt: Date; id: string } | null;
  q: string;
  sort: 'asc' | 'desc';
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasNext: boolean;
  hasPrevious: boolean;
  nextCursor: string | null;
}

const pageSchema = z.coerce.number().int().min(1).max(1_000_000).catch(1);

export function parsePageParams(
  searchParams: { page?: string; limit?: string },
  options: { defaultLimit?: number; maxLimit?: number } = {}
): { page: number; limit: number; skip: number; totalPages: (total: number) => number } {
  const defaultLimit = Math.min(100, Math.max(1, options.defaultLimit ?? 25));
  const maxLimit = Math.min(100, Math.max(1, options.maxLimit ?? 100));
  const rawLimit = z.coerce.number().int().catch(defaultLimit).parse(searchParams.limit ?? defaultLimit);
  const limit = Math.min(maxLimit, Math.max(1, rawLimit));
  const page = pageSchema.parse(searchParams.page ?? 1);
  return { page, limit, skip: (page - 1) * limit, totalPages: (total: number) => Math.max(1, Math.ceil(total / limit)) };
}

export function encodeCursor(input: { createdAt: Date | string; id: string }): string {
  const createdAt = (!(input.createdAt instanceof Date) ? new Date(input.createdAt) : input.createdAt).toISOString();
  return Buffer.from(JSON.stringify({ c: createdAt, i: input.id })).toString('base64url');
}

export function decodeCursor(raw: string | null | undefined): { createdAt: Date; id: string } | null {
  if (!raw || raw.length > 500) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { c?: unknown; i?: unknown };
    if (typeof parsed.c !== 'string' || typeof parsed.i !== 'string') return null;
    const createdAt = new Date(parsed.c);
    if (Number.isNaN(createdAt.getTime()) || parsed.i.length > 100) return null;
    return { createdAt, id: parsed.i };
  } catch {
    return null;
  }
}

export function parseListParams(
  request: Request,
  options: { defaultLimit?: number; maxLimit?: number } = {}
): PageParams {
  const url = new URL(request.url);
  const defaultLimit = options.defaultLimit ?? 25;
  const maxLimit = Math.min(100, Math.max(1, options.maxLimit ?? 100));
  const rawLimit = Number(url.searchParams.get('limit') ?? defaultLimit);
  const limit = Number.isFinite(rawLimit) ? Math.min(maxLimit, Math.max(1, Math.floor(rawLimit))) : defaultLimit;
  const rawPage = Number(url.searchParams.get('page') ?? 1);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;
  const cursor = decodeCursor(url.searchParams.get('cursor'));
  const sort = url.searchParams.get('sort') === 'asc' ? 'asc' : 'desc';
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  return { page, limit, skip: cursor ? 0 : (page - 1) * limit, cursor, q, sort };
}

export function pageMeta(total: number, page: number, limit: number, nextCursor: string | null = null): PageMeta {
  const pages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    pages,
    hasNext: page < pages,
    hasPrevious: page > 1,
    nextCursor,
  };
}

/** Adds a stable cursor condition for `ORDER BY createdAt <sort>, id <sort>` queries. */
export function cursorCondition(cursor: { createdAt: Date; id: string } | null, sort: 'asc' | 'desc' = 'desc') {
  if (!cursor) return {};
  const op = sort === 'asc' ? 'gt' : 'lt';
  return {
    OR: [
      { createdAt: { [op]: cursor.createdAt } },
      { createdAt: cursor.createdAt, id: { [op]: cursor.id } },
    ],
  };
}
