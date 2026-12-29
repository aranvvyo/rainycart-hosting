import { customerSafeCopy } from '@/lib/soulixer-ops';

/** Database-backed homepage content (pure helpers). All values are editable from Admin → Homepage & SEO. */

export interface HomepageContent {
  announcement: string;
  announcementHref: string;
  heroEyebrow: string;
  heroTitle: string;
  heroHighlight: string;
  heroDescription: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  seoTitle: string;
  seoDescription: string;
  contactEmail: string;
  footerBlurb: string;
}

export const DEFAULT_HOMEPAGE: HomepageContent = {
  announcement: '',
  announcementHref: '',
  heroEyebrow: 'VPS, RDP & game server hosting',
  heroTitle: 'Hosting that works',
  heroHighlight: 'the way it should.',
  heroDescription:
    'VPS, Windows RDP and game server hosting with clear pricing, local payment methods and one dashboard for every order, invoice and service. Choose a plan, pay securely and track your order from purchase to activation.',
  primaryCtaLabel: 'Explore Plans',
  primaryCtaHref: '/pricing',
  secondaryCtaLabel: 'View Services',
  secondaryCtaHref: '/products',
  seoTitle: 'Swappy Hosting — VPS, RDP & Game Server Hosting',
  seoDescription:
    'VPS, Windows RDP and game server hosting with clear pricing, UPI and crypto payments, and five local currencies.',
  contactEmail: 'support@rainycart.host',
  footerBlurb: 'Premium VPS, RDP and game server hosting built for speed, security and honest pricing.',
};

function str(value: unknown, fallback: string, max: number): string {
  return typeof value === 'string' ? customerSafeCopy(value).slice(0, max) : fallback;
}

/** Only internal paths or https links are accepted for links edited by an admin. */
function safeHref(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return fallback;
  if (text.startsWith('/') && !text.startsWith('//')) return text.slice(0, 300);
  if (text.startsWith('https://')) return text.slice(0, 300);
  return fallback;
}

const LEGACY_DEFAULTS: Partial<HomepageContent> = {
  heroEyebrow: 'Pterodactyl game hosting, built into Swappy',
  heroTitle: 'Power Your World.',
  heroHighlight: 'Host Without Limits.',
  seoTitle: 'Swappy Hosting — Power Your World. Host Without Limits.',
};

export function sanitizeHomepageContent(raw: unknown): HomepageContent {
  const input = (raw && typeof raw === 'object' ? { ...(raw as Partial<HomepageContent>) } : {}) as Partial<HomepageContent>;
  // Rows saved with the old default copy fall back to the current defaults so the storefront reads consistently.
  for (const key of Object.keys(LEGACY_DEFAULTS) as (keyof HomepageContent)[]) {
    if (input[key] === LEGACY_DEFAULTS[key]) delete input[key];
  }
  if (typeof input.seoDescription === 'string' && input.seoDescription.includes('Pterodactyl')) delete input.seoDescription;
  if (typeof input.heroDescription === 'string' && input.heroDescription.includes('Pterodactyl')) delete input.heroDescription;
  return {
    announcement: str(input.announcement, DEFAULT_HOMEPAGE.announcement, 200),
    announcementHref: input.announcementHref ? safeHref(input.announcementHref, '') : '',
    heroEyebrow: str(input.heroEyebrow, DEFAULT_HOMEPAGE.heroEyebrow, 120) || DEFAULT_HOMEPAGE.heroEyebrow,
    heroTitle: str(input.heroTitle, DEFAULT_HOMEPAGE.heroTitle, 120) || DEFAULT_HOMEPAGE.heroTitle,
    heroHighlight: str(input.heroHighlight, DEFAULT_HOMEPAGE.heroHighlight, 120) || DEFAULT_HOMEPAGE.heroHighlight,
    heroDescription: str(input.heroDescription, DEFAULT_HOMEPAGE.heroDescription, 600) || DEFAULT_HOMEPAGE.heroDescription,
    primaryCtaLabel: str(input.primaryCtaLabel, DEFAULT_HOMEPAGE.primaryCtaLabel, 40) || DEFAULT_HOMEPAGE.primaryCtaLabel,
    primaryCtaHref: safeHref(input.primaryCtaHref, DEFAULT_HOMEPAGE.primaryCtaHref),
    secondaryCtaLabel: str(input.secondaryCtaLabel, DEFAULT_HOMEPAGE.secondaryCtaLabel, 40) || DEFAULT_HOMEPAGE.secondaryCtaLabel,
    secondaryCtaHref: safeHref(input.secondaryCtaHref, DEFAULT_HOMEPAGE.secondaryCtaHref),
    seoTitle: str(input.seoTitle, DEFAULT_HOMEPAGE.seoTitle, 70) || DEFAULT_HOMEPAGE.seoTitle,
    seoDescription: str(input.seoDescription, DEFAULT_HOMEPAGE.seoDescription, 180) || DEFAULT_HOMEPAGE.seoDescription,
    contactEmail: str(input.contactEmail, DEFAULT_HOMEPAGE.contactEmail, 120) || DEFAULT_HOMEPAGE.contactEmail,
    footerBlurb: str(input.footerBlurb, DEFAULT_HOMEPAGE.footerBlurb, 300) || DEFAULT_HOMEPAGE.footerBlurb,
  };
}
