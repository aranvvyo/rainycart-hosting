import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import { customerSafeCopy } from '@/lib/soulixer-ops';

interface LegalDoc { title: string; updated: string; intro: string; sections: { heading: string; paragraphs: string[] }[] }

const DOCS: Record<string, LegalDoc> = {
  terms: {
    title: 'Terms of Service',
    updated: '24 December 2026',
    intro: 'These terms govern your use of Swappy Hosting services, including VPS, Windows RDP, game servers, wallet balances, the partner API and the affiliate program. By ordering or using a service you agree to these terms.',
    sections: [
      { heading: '1. Services and eligibility', paragraphs: ['You must provide accurate account information, keep your credentials secure and be at least 18 years old or have permission from a legal guardian. You are responsible for all activity under your account and for the content hosted on your services.', 'Service specifications (CPU, RAM, storage, bandwidth, location and software) are shown at checkout and recorded on your order. Minor technical variations may occur where required for stability or availability.'] },
      { heading: '2. Orders, billing and renewals', paragraphs: ['Prices are stored in USD and displayed in your selected currency using the store\'s effective exchange rate. The rate used for an order is fixed on the order and its invoice. Payment settlement currency depends on the gateway: our UPI payment provider settles INR, our crypto payment provider settles USD and wallet balances are held in USD.', 'Services activate only after payment is verified on our server. Renewals are due on the date shown for each service. You can renew early from your wallet. Services that pass their renewal date may be suspended or terminated, and data may be removed after a reasonable grace period.', 'Wallet funds are prepaid credit for Swappy services, are not transferable and cannot be withdrawn as cash except where required by law or expressly approved by us.'] },
      { heading: '3. Acceptable use', paragraphs: ['Your use of the services must comply with our Acceptable Use Policy. Prohibited activity includes illegal content, malware, phishing, spam, attacks on third parties, unauthorized access attempts, cryptocurrency mining without written approval, and excessive resource use that affects other customers.', 'We may suspend or terminate services that violate these terms, present a security risk or are subject to legal process. Where reasonable, we will notify you and give you a chance to resolve the issue.'] },
      { heading: '4. Refunds and cancellations', paragraphs: ['Refund eligibility is described in our Refund Policy. Cancellation requests can be submitted from the service page and take effect after our billing team confirms the details. Cancelling a service does not automatically refund previous payments.', 'If a paid order cannot be provisioned, we will provide the service, refund the wallet balance or arrange a refund through the original payment provider where supported.'] },
      { heading: '5. Availability and liability', paragraphs: ['We work to keep services online and secure but do not guarantee uninterrupted or error-free operation. Scheduled maintenance is announced where practical. Our total liability for any claim is limited to the amount you paid for the affected service in the preceding month, to the extent permitted by law.', 'You are responsible for maintaining your own backups of important data. Backups offered through the game panel are best-effort and depend on your plan\'s backup slots.'] },
      { heading: '6. Partner and affiliate programs', paragraphs: ['Partner accounts require approval and are subject to wholesale terms, wallet balances, order limits and API rate limits shown in the partner dashboard. Partners are responsible for their own end customers, billing and support promises.', 'Affiliate commission is credited when a referred customer\'s order is paid and may be reversed for fraudulent signups, chargebacks or policy violations. Payouts are arranged by our billing team.'] },
      { heading: '7. Changes and contact', paragraphs: ['We may update these terms as our services evolve. Material changes will be announced in the dashboard or by notification. Questions about these terms can be sent through the support ticket system or to support@rainycart.host.'] },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: '24 December 2026',
    intro: 'This policy explains what information Swappy Hosting collects, how we use it and the choices you have. We collect only what we need to run your hosting account and keep payments secure.',
    sections: [
      { heading: '1. Information we collect', paragraphs: ['Account data: name, email address, hashed password, optional phone number and country, display currency, theme preference and two-factor authentication secret (encrypted).', 'Billing and order data: orders, invoices, payments, wallet transactions, payment provider references and settlement amounts. We do not store full card numbers or crypto private keys; payments are handled by our UPI payment provider, our crypto payment provider or your wallet.', 'Technical data: IP address, browser user agent, session records, audit logs of account and admin actions, and API logs for provider integrations.'] },
      { heading: '2. How we use information', paragraphs: ['To provide hosting services, process verified payments, provision and manage servers, send service and security notifications, prevent fraud and abuse, provide support, and meet legal and accounting obligations.', 'We do not sell your personal data. We share only the minimum necessary with infrastructure and payment providers (for example game hosting infrastructure and payment processors) to deliver the service you requested.'] },
      { heading: '3. Cookies and local storage', paragraphs: ['We use a secure, HTTP-only session cookie to keep you signed in, and browser local storage for theme, display currency and sidebar preferences. We do not use advertising trackers.'] },
      { heading: '4. Security and retention', paragraphs: ['Passwords are hashed with bcrypt. Infrastructure API keys, payment secrets and service credentials are encrypted at rest with AES-256-GCM. Access is restricted by role-based permissions and every sensitive action is logged.', 'We keep account and billing records while your account is active and as required for tax, accounting and dispute resolution. You may request deletion of your account by contacting support, subject to records we must retain by law.'] },
      { heading: '5. Your rights', paragraphs: ['You can access and update your profile and security settings in the dashboard. Depending on your location, you may have the right to request a copy of your data, correction or deletion. Contact support@rainycart.host for privacy requests.'] },
    ],
  },
  refunds: {
    title: 'Refund Policy',
    updated: '24 December 2026',
    intro: 'We want you to feel confident ordering hosting. This policy explains when refunds are available and how they are processed for wallet, UPI and cryptocurrency payments.',
    sections: [
      { heading: '1. Before a service is delivered', paragraphs: ['If you paid for an order and we cannot provision or deliver the service you ordered (for example, a product is unavailable or a game server setup cannot be completed), you are entitled to a full refund to your Swappy wallet or, where supported by the payment provider, to the original payment method.', 'Manual VPS and RDP orders are set up by our team after payment. If setup takes longer than expected you may request cancellation before credentials are delivered for a full refund.'] },
      { heading: '2. After a service is active', paragraphs: ['Because hosting resources are reserved immediately, payments for active services are generally non-refundable. If you experience a technical fault that we cannot resolve within a reasonable time, we may offer prorated wallet credit or a refund at our discretion.', 'Renewal payments are refundable only if the renewal was charged in error or the service could not be restored. Cancelling a service stops future renewals; it does not refund time already used.'] },
      { heading: '3. Wallet funds', paragraphs: ['Wallet top-ups are credited after verified payment and are non-refundable as cash. If an administrator determines that a top-up was made in error, the unused portion may be refunded to the original payment method where the gateway supports it.'] },
      { heading: '4. Payment method limits', paragraphs: ['our UPI payment provider settles payments in INR via UPI; our crypto payment provider settles cryptocurrency invoices in USD. Gateway-side refunds depend on provider capabilities and are reviewed case by case by our billing team. Where a gateway refund is not possible, approved refunds are issued to your Swappy wallet in USD.', 'Cryptocurrency payments are volatile; refund amounts are based on the USD value recorded when the payment was verified, not on later coin prices.'] },
      { heading: '5. How to request a refund', paragraphs: ['Open a Billing ticket from your dashboard with the invoice number and reason. We aim to reply within two business days. Approved wallet refunds are credited by an administrator and recorded in your wallet ledger and audit log.'] },
    ],
  },
  'acceptable-use': {
    title: 'Acceptable Use Policy',
    updated: '24 December 2026',
    intro: 'This policy keeps Swappy Hosting fast, stable and lawful for every customer. It applies to all services, including VPS, RDP desktops, game servers, partner orders and the API.',
    sections: [
      { heading: '1. Prohibited content and activity', paragraphs: ['Illegal content or activity under applicable law, including child sexual abuse material, malware, ransomware, phishing kits, credential dumps and pirated software.', 'Network abuse: port scanning third parties, DDoS attacks, botnet command and control, spam, mass unsolicited email, open mail relays, proxy/VPN exit abuse and attempts to bypass fraud or rate controls.', 'Unauthorized access: attempting to access other customers\' servers, panels, accounts or data; probing or exploiting vulnerabilities outside your own service.', 'Cryptocurrency mining, resource resale or intensive compute (such as AI training or rendering farms) on plans not explicitly sold for that purpose, unless approved in writing.'] },
      { heading: '2. Resource use', paragraphs: ['Plans include fair-share CPU, memory, disk and bandwidth limits. Sustained usage that degrades other customers on shared infrastructure may result in throttling, suspension or a request to upgrade.', 'Game servers must comply with the game publisher\'s terms. You are responsible for the mods, plugins and content you install. Game profiles are provided for legitimate game hosting only.'] },
      { heading: '3. Account security', paragraphs: ['Keep your password, API keys and console access secure. You are responsible for actions taken through your account or partner keys. Report suspected compromise to support immediately.'] },
      { heading: '4. Enforcement', paragraphs: ['We investigate reports of abuse. Depending on severity we may issue a warning, suspend a service, require remediation, or terminate the service and account. Serious abuse may be reported to law enforcement without prior notice.', 'Where a suspension is applied for a suspected violation, you may contact support through a ticket to request a review.'] },
      { heading: '5. Partner and API responsibilities', paragraphs: ['Partners must pass these requirements to their customers and must not use the API for automated abuse, mass free-trial creation, fraud or bypassing order limits. API access may be revoked for violations.'] },
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const doc = DOCS[slug];
  return { title: doc ? doc.title : 'Legal' };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = DOCS[slug];
  if (!doc) notFound();
  const clean = (text: string) =>
    customerSafeCopy(text)
      .replace(/our UPI payment provider/g, 'our UPI payment provider')
      .replace(/our crypto payment provider/g, 'our crypto payment provider')
      .replace(/infrastructure keys/gi, 'infrastructure keys');
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <Link href="/" className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft className="h-4 w-4" /> Back to home</Link>
      <div className="eyebrow mb-3"><span className="eyebrow-dot" /> Legal</div>
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.04em] text-ink sm:text-4xl">{doc.title}</h1>
      <p className="mt-2 flex items-center gap-2 text-xs text-muted"><FileText className="h-3.5 w-3.5" /> Last updated {doc.updated}</p>
      <p className="mt-5 text-base leading-relaxed text-muted">{clean(doc.intro)}</p>
      <div className="mt-8 flex flex-wrap gap-2">
        {Object.entries(DOCS).map(([key, item]) => (
          <Link key={key} href={`/legal/${key}`} className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${key === slug ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-muted hover:border-brand/40 hover:text-ink'}`}>{item.title}</Link>
        ))}
      </div>
      <div className="mt-10 space-y-8">
        {doc.sections.map((section) => (
          <section key={section.heading} className="rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">{clean(section.heading)}</h2>
            {section.paragraphs.map((paragraph, index) => <p key={index} className="mt-3 text-sm leading-relaxed text-muted">{clean(paragraph)}</p>)}
          </section>
        ))}
      </div>
      <p className="mt-8 text-xs leading-relaxed text-muted">These documents are provided for transparency about how Swappy Hosting operates. For questions, open a support ticket or email support@rainycart.host.</p>
    </div>
  );
}
