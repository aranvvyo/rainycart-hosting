import Link from 'next/link';
import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'relative inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br from-[#A6FF4D] to-[#4CDA2B] shadow-[0_6px_18px_-6px_rgba(100,232,61,0.65)]',
        className
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 36 36" className="h-[26px] w-[26px]" fill="none">
        <path d="M8 12h17M19 6l6 6-6 6" stroke="#07130A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M28 24H11M17 18l-6 6 6 6" stroke="#07130A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function Logo({
  href = '/',
  compact = false,
  className,
  labelClassName,
}: {
  href?: string;
  compact?: boolean;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <Link href={href} className={cn('group inline-flex items-center gap-2.5', className)} aria-label="Swappy Hosting — home">
      <LogoMark className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-3deg]" />
      <span className={cn('flex flex-col leading-none', labelClassName)}>
        <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-ink">
          Swap<span className="text-brand">py</span>
        </span>
        {!compact && <span className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.32em] text-muted">Hosting</span>}
      </span>
    </Link>
  );
}
