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
        <path
          d="M9.2 18.4a6.3 6.3 0 0 1 6.3-6.3c2.5 0 4.7 1.5 5.7 3.7.6-.3 1.4-.4 2.1-.4a4.9 4.9 0 1 1 0 9.8H10.6a4.7 4.7 0 0 1-4.7-4.3c-.1-2.6 1.4-4.5 3.3-5.2Z"
          fill="#07130A"
        />
        <path d="M12.2 24.8 11 28.6M17.5 24.8l-1.2 3.8M22.8 24.8l-1.2 3.8" stroke="#07130A" strokeWidth="2.1" strokeLinecap="round" />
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
    <Link href={href} className={cn('group inline-flex items-center gap-2.5', className)} aria-label="RainyCart Hosting — home">
      <LogoMark className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-3deg]" />
      <span className={cn('flex flex-col leading-none', labelClassName)}>
        <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-ink">
          Rainy<span className="text-brand">Cart</span>
        </span>
        {!compact && <span className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.32em] text-muted">Hosting</span>}
      </span>
    </Link>
  );
}
