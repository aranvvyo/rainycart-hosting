import Link from 'next/link';
import { ArrowUpRight, Mail } from 'lucide-react';
import { Logo } from '@/components/logo';
import { getHomepageContent } from '@/lib/homepage-server';

const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: 'Hosting',
    links: [
      { label: 'Linux VPS', href: '/products#linux-vps' },
      { label: 'Windows RDP', href: '/products#windows-rdp' },
      { label: 'Windows VPS', href: '/products#windows-vps' },
      { label: 'Dedicated Servers', href: '/products#dedicated-servers' },
      { label: 'Game Servers', href: '/products#game-servers' },
      { label: 'Minecraft Hosting', href: '/products#minecraft-java' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'Why Swappy', href: '/#why' },
      { label: 'Global locations', href: '/#locations' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'Reseller program', href: '/reseller' },
      { label: 'Reseller API docs', href: '/reseller/docs' },
    ],
  },
  {
    title: 'Account',
    links: [
      { label: 'Sign in', href: '/login' },
      { label: 'Create account', href: '/register' },
      { label: 'Customer dashboard', href: '/dashboard' },
      { label: 'Support tickets', href: '/dashboard/tickets' },
      { label: 'Affiliate program', href: '/dashboard/affiliates' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Terms of service', href: '/legal/terms' },
      { label: 'Privacy policy', href: '/legal/privacy' },
      { label: 'Refund policy', href: '/legal/refunds' },
      { label: 'Acceptable use', href: '/legal/acceptable-use' },
    ],
  },
];

export async function Footer() {
  const content = await getHomepageContent().catch(() => null);
  return (
    <footer className="relative mt-24 border-t border-line bg-surface/60">
      <div className="container-x py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.15fr_2fr]">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-5 text-sm leading-relaxed text-muted">
              {content?.footerBlurb ?? 'Premium VPS, RDP and game server hosting built for speed, security and honest pricing.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2 text-[11px] font-bold text-muted">
              <span className="rounded-lg border border-line bg-card px-2.5 py-1.5">UPI</span>
              <span className="rounded-lg border border-line bg-card px-2.5 py-1.5">Crypto</span>
              <span className="rounded-lg border border-line bg-card px-2.5 py-1.5">Wallet</span>
              <span className="rounded-lg border border-line bg-card px-2.5 py-1.5">USD · EUR · INR · PKR · BDT</span>
            </div>
            <a href={`mailto:${content?.contactEmail ?? 'support@rainycart.host'}`} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
              <Mail className="h-4 w-4" /> {content?.contactEmail ?? 'support@rainycart.host'}
            </a>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {COLUMNS.map((column) => (
              <div key={column.title}>
                <h3 className="mb-4 text-[11px] font-bold uppercase tracking-[0.18em] text-ink">{column.title}</h3>
                <ul className="space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="group inline-flex items-center gap-1 text-sm text-muted transition hover:text-ink">
                        {link.label}
                        <ArrowUpRight className="h-3 w-3 opacity-0 transition group-hover:opacity-60" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Swappy Hosting. All rights reserved.</p>
          <p className="max-w-xl leading-relaxed">
            Prices are stored in USD and converted for display. Invoices always keep the transaction currency. Payment method availability depends on store configuration.
          </p>
        </div>
      </div>
    </footer>
  );
}
