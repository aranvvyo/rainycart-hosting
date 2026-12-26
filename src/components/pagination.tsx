import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Server-rendered pagination links that preserve filters and search query. */
export function Pagination({
  page,
  pages,
  basePath,
  params,
}: {
  page: number;
  pages: number;
  basePath: string;
  params?: Record<string, string | undefined>;
}) {
  if (pages <= 1) return null;
  const hrefFor = (nextPage: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value && key !== 'page') query.set(key, value);
    }
    if (nextPage > 1) query.set('page', String(nextPage));
    const suffix = query.toString();
    return suffix ? `${basePath}?${suffix}` : basePath;
  };
  const start = Math.max(1, page - 2);
  const end = Math.min(pages, page + 2);
  const numbers = Array.from({ length: end - start + 1 }, (_, index) => start + index);
  const linkClass = 'inline-flex h-9 min-w-9 items-center justify-center rounded-xl border px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50';

  return (
    <nav aria-label="Pagination" className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-muted">
        Page <span className="font-bold text-ink">{page}</span> of <span className="font-bold text-ink">{pages}</span>
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          href={hrefFor(Math.max(1, page - 1))}
          aria-disabled={page <= 1}
          tabIndex={page <= 1 ? -1 : undefined}
          className={cn(linkClass, 'gap-1 border-line bg-card text-ink hover:border-brand/40', page <= 1 && 'pointer-events-none opacity-40')}
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </Link>
        {numbers.map((item) => (
          <Link
            key={item}
            href={hrefFor(item)}
            aria-current={item === page ? 'page' : undefined}
            className={cn(linkClass, item === page ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink')}
          >
            {item}
          </Link>
        ))}
        <Link
          href={hrefFor(Math.min(pages, page + 1))}
          aria-disabled={page >= pages}
          tabIndex={page >= pages ? -1 : undefined}
          className={cn(linkClass, 'gap-1 border-line bg-card text-ink hover:border-brand/40', page >= pages && 'pointer-events-none opacity-40')}
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </nav>
  );
}
