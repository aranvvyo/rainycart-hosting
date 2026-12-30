import type { Metadata, Viewport } from 'next';
import { Manrope, Sora } from 'next/font/google';
import './globals.css';
import { CurrencyProvider, ThemeProvider } from '@/components/providers';
import { LiquidBackground } from '@/components/liquid-background';
import { getViewer } from '@/lib/auth';
import { getEffectiveRates } from '@/lib/currency';
import type { CurrencyCode } from '@/lib/constants';

const sans = Manrope({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Sora({ subsets: ['latin'], variable: '--font-display', display: 'swap', weight: ['500', '600', '700', '800'] });

export const metadata: Metadata = {
  title: {
    default: 'Swappy Hosting — VPS, RDP & Game Server Hosting',
    template: '%s · Swappy Hosting',
  },
  description:
    'VPS, Windows RDP and game server hosting with clear pricing, UPI and crypto payments, and five local currencies.',
  applicationName: 'Swappy Hosting',
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
  },
  openGraph: {
    title: 'Swappy Hosting — VPS, RDP & Game Server Hosting',
    description: 'Premium VPS, RDP and game server hosting with automated provisioning.',
    type: 'website',
  },
};

// Every page reads live database state (session, currency rates, catalog), so render on demand.
export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#080B0D' },
    { media: '(prefers-color-scheme: light)', color: '#F3F6F3' },
  ],
  width: 'device-width',
  initialScale: 1,
};

const themeScript = `(function(){try{var s=localStorage.getItem('rc_theme');var d=s==='dark'||(!s&&!window.matchMedia('(prefers-color-scheme: light)').matches);document.documentElement.classList.toggle('dark',d);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){document.documentElement.classList.add('dark');}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer().catch(() => null);
  let rates: Record<CurrencyCode, number> = { USD: 1, EUR: 0, INR: 0, PKR: 0, BDT: 0 };
  try {
    rates = (await getEffectiveRates()).rates;
  } catch (error) {
    console.error('[layout] currency rates are unavailable', error);
  }
  const initialCurrency = (viewer?.currency as CurrencyCode | undefined) ?? 'USD';

  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${display.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      </head>
      <body className="min-h-screen font-sans antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-brand-ink"
        >
          Skip to content
        </a>
        <LiquidBackground />
        <ThemeProvider>
          <CurrencyProvider initialCurrency={initialCurrency} rates={rates} isAuthenticated={Boolean(viewer)}>
            {children}
          </CurrencyProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
