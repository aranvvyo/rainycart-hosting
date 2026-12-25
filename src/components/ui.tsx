import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'soft';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const base =
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-bold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97]';

const variants: Record<Variant, string> = {
  primary:
    'bg-brand text-brand-ink shadow-[0_10px_28px_-12px_rgb(var(--brand)/0.7)] hover:-translate-y-0.5 hover:bg-brand-strong hover:shadow-[0_14px_32px_-12px_rgb(var(--brand)/0.75)]',
  secondary: 'border border-line bg-card text-ink shadow-soft hover:-translate-y-0.5 hover:border-brand/40 hover:bg-elevated',
  outline: 'border border-brand/40 bg-brand-soft/40 text-ink hover:border-brand hover:bg-brand-soft',
  ghost: 'text-muted hover:bg-elevated hover:text-ink',
  danger: 'bg-danger/10 text-danger hover:bg-danger/20',
  soft: 'bg-brand-soft text-ink hover:bg-brand/20',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-5 text-[15px] sm:px-6',
  icon: 'h-10 w-10 p-0',
};

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ComponentProps<'button'> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...props}>
      {children}
    </Link>
  );
}

export function Card({ className, children, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('card-base', className)} {...props}>
      {children}
    </div>
  );
}

export function Badge({
  children,
  variant = 'neutral',
  className,
}: {
  children: ReactNode;
  variant?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'outline' | 'brand';
  className?: string;
}) {
  const styles: Record<string, string> = {
    neutral: 'border-line bg-elevated text-muted',
    success: 'border-brand/25 bg-brand/12 text-brand',
    brand: 'border-brand/30 bg-brand text-brand-ink',
    warning: 'border-warning/25 bg-warning/10 text-warning',
    danger: 'border-danger/25 bg-danger/10 text-danger',
    info: 'border-info/25 bg-info/10 text-info',
    outline: 'border-line bg-transparent text-muted',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold leading-none',
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

const statusVariants: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand'> = {
  ACTIVE: 'success',
  PAID: 'success',
  SUCCESS: 'success',
  PROCESSED: 'success',
  HEALTHY: 'success',
  SYNCED: 'success',
  ANSWERED: 'success',
  APPROVED: 'success',
  PENDING: 'warning',
  PENDING_PAYMENT: 'warning',
  PROVISIONING: 'info',
  PROCESSING: 'info',
  RECEIVED: 'info',
  OPEN: 'info',
  INVOICED: 'info',
  PENDING_SETUP: 'warning',
  SUSPENDED: 'danger',
  FAILED: 'danger',
  PROVISIONING_FAILED: 'danger',
  EXPIRED: 'danger',
  CANCELLED: 'neutral',
  TERMINATED: 'neutral',
  REFUNDED: 'info',
  UNDERPAID: 'warning',
  CLOSED: 'neutral',
  IGNORED: 'neutral',
  INVALID_SIGNATURE: 'danger',
  DONE: 'success',
  REJECTED: 'danger',
};

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  const variant = statusVariants[status] ?? 'neutral';
  const dots: Record<string, string> = {
    success: 'bg-brand',
    warning: 'bg-warning',
    danger: 'bg-danger',
    info: 'bg-info',
    neutral: 'bg-muted',
    brand: 'bg-brand',
  };
  const text = label ?? status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <Badge variant={variant} className={className}>
      <span className={cn('h-1.5 w-1.5 rounded-full', dots[variant], ['PENDING', 'PENDING_PAYMENT', 'PROVISIONING', 'PROCESSING'].includes(status) && 'animate-pulse-dot')} />
      {text}
    </Badge>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="field-label">
          {label}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1.5 text-xs leading-relaxed text-muted">{hint}</p>}
      {error && <p className="mt-1.5 text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  align?: 'left' | 'center';
  className?: string;
}) {
  return (
    <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center', className)}>
      {eyebrow && (
        <div className={cn('eyebrow mb-3', align === 'center' && 'justify-center')}>
          <span className="eyebrow-dot" />
          {eyebrow}
        </div>
      )}
      <h2 className="text-balance font-display text-3xl font-bold tracking-[-0.035em] text-ink sm:text-4xl">{title}</h2>
      {description && <p className="mt-4 text-balance text-[15px] leading-relaxed text-muted sm:text-base">{description}</p>}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 text-center', compact ? 'py-9' : 'py-14', className)}>
      <div className="relative mb-5">
        <div className="absolute inset-0 rounded-2xl bg-brand/20 blur-xl" aria-hidden="true" />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-brand/20 bg-brand-soft text-brand">
          <Icon className="h-6 w-6" strokeWidth={1.8} />
        </div>
      </div>
      <h3 className="font-display text-lg font-bold tracking-tight text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-2 text-brand">{eyebrow}</div>}
        <h1 className="font-display text-2xl font-bold tracking-[-0.03em] text-ink sm:text-[28px]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-xl bg-elevated', className)}>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/10 to-transparent" />
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-line', className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-line bg-elevated px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted">{children}</kbd>;
}
