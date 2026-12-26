'use client';

import { useState } from 'react';
import { Globe2, Save, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui';
import { adminApi, Feedback, useAdminAction } from '@/components/admin/admin-kit';
import type { PricingTier, PricingTierConfig } from '@/lib/pricing-tiers';
import type { HomepageContent } from '@/lib/homepage';

/* ---------------------------- Pricing profiles ---------------------------- */

export function PricingTiersAdmin({ initial }: { initial: PricingTierConfig }) {
  const { busy, feedback, run } = useAdminAction();
  const [min, setMin] = useState(String(initial.minMultiplier));
  const [max, setMax] = useState(String(initial.maxMultiplier));
  const [tiers, setTiers] = useState<PricingTier[]>(initial.tiers);

  const update = (id: string, patch: Partial<PricingTier>) => {
    setTiers((current) => current.map((tier) => (tier.id === id ? { ...tier, ...patch } : tier)));
  };

  const save = () =>
    run('save', async () => {
      await adminApi('pricing', 'PATCH', {
        minMultiplier: Number(min),
        maxMultiplier: Number(max),
        tiers: tiers.map((tier) => ({
          ...tier,
          name: tier.name.trim(),
          description: tier.description.trim(),
          multiplier: Number(tier.multiplier),
          minOrders: Number(tier.minOrders),
          minSpentUsd: Number(tier.minSpentUsd),
          benefits: tier.benefits.map((item) => item.trim()).filter(Boolean),
          featureLimits: tier.featureLimits.map((item) => item.trim()).filter(Boolean),
        })),
      });
      return 'Pricing profiles saved. Checkout prices update immediately.';
    });

  return (
    <div className="space-y-6">
      <div className="card-base p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">
          <SlidersHorizontal className="h-4 w-4 text-brand" /> Server-side price guardrails
        </h2>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">
          Five customer pricing profiles are available. A multiplier below 1 is a discount, 1 is list price and above 1 is an adjustment. The server resolves the multiplier by tier id and rejects any price sent by the browser. Keep every tier between the minimum and maximum below.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="tier-min">Minimum permitted multiplier</label>
            <input id="tier-min" type="number" min={0.5} max={1} step={0.01} className="input-base" value={min} onChange={(event) => setMin(event.target.value)} />
            <p className="mt-1 text-[11px] text-muted">For example 0.75 means no tier can discount more than 25%.</p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="tier-max">Maximum permitted multiplier</label>
            <input id="tier-max" type="number" min={1} max={3} step={0.01} className="input-base" value={max} onChange={(event) => setMax(event.target.value)} />
            <p className="mt-1 text-[11px] text-muted">For example 1.25 caps any premium adjustment at 25%.</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {tiers.map((tier, index) => {
          const pct = Math.round((1 - Number(tier.multiplier)) * 100);
          return (
            <div key={tier.id} className="card-base p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-elevated text-[11px] font-extrabold text-ink">{index + 1}</span>
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: tier.color }} />
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted">{tier.id}</span>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                  <input type="checkbox" checked={tier.active} onChange={(event) => update(tier.id, { active: event.target.checked })} className="h-4 w-4 accent-[#37e08a]" /> Active
                </label>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-name-${tier.id}`}>Tier name</label>
                  <input id={`tier-name-${tier.id}`} className="input-base h-9 text-sm" value={tier.name} onChange={(event) => update(tier.id, { name: event.target.value })} maxLength={40} required />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-mult-${tier.id}`}>
                    Multiplier <span className={pct > 0 ? 'text-brand' : pct < 0 ? 'text-warning' : 'text-muted'}>({pct > 0 ? `${pct}% off` : pct < 0 ? `${Math.abs(pct)}% more` : 'list price'})</span>
                  </label>
                  <input id={`tier-mult-${tier.id}`} type="number" min={Number(min)} max={Number(max)} step={0.01} className="input-base h-9 text-sm" value={tier.multiplier} onChange={(event) => update(tier.id, { multiplier: Number(event.target.value) })} required />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-desc-${tier.id}`}>Description</label>
                  <input id={`tier-desc-${tier.id}`} className="input-base h-9 text-sm" value={tier.description} onChange={(event) => update(tier.id, { description: event.target.value })} maxLength={240} />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-color-${tier.id}`}>Display colour</label>
                  <div className="flex gap-2">
                    <input type="color" aria-label={`${tier.name} colour picker`} className="h-9 w-10 cursor-pointer rounded-lg border border-line bg-surface p-1" value={tier.color} onChange={(event) => update(tier.id, { color: event.target.value })} />
                    <input id={`tier-color-${tier.id}`} className="input-base h-9 font-mono text-xs" value={tier.color} onChange={(event) => update(tier.id, { color: event.target.value })} maxLength={7} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-orders-${tier.id}`}>Min paid orders</label>
                    <input id={`tier-orders-${tier.id}`} type="number" min={0} step={1} className="input-base h-9 text-sm" value={tier.minOrders} onChange={(event) => update(tier.id, { minOrders: Number(event.target.value) })} />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-spent-${tier.id}`}>Min spend (USD)</label>
                    <input id={`tier-spent-${tier.id}`} type="number" min={0} step={1} className="input-base h-9 text-sm" value={tier.minSpentUsd} onChange={(event) => update(tier.id, { minSpentUsd: Number(event.target.value) })} />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-benefits-${tier.id}`}>Benefits (one per line)</label>
                  <textarea id={`tier-benefits-${tier.id}`} className="input-base min-h-[70px] py-2 text-xs" value={tier.benefits.join('\n')} onChange={(event) => update(tier.id, { benefits: event.target.value.split('\n') })} />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-ink" htmlFor={`tier-limits-${tier.id}`}>Feature limits / eligibility notes (one per line)</label>
                  <textarea id={`tier-limits-${tier.id}`} className="input-base min-h-[60px] py-2 text-xs" value={tier.featureLimits.join('\n')} onChange={(event) => update(tier.id, { featureLimits: event.target.value.split('\n') })} />
                </div>
                <div className="flex flex-wrap gap-4 sm:col-span-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                    <input type="checkbox" checked={tier.requiresVerified} onChange={(event) => update(tier.id, { requiresVerified: event.target.checked })} className="h-4 w-4 accent-[#37e08a]" /> Requires verified email
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                    <input type="checkbox" checked={tier.resellerOnly} onChange={(event) => update(tier.id, { resellerOnly: event.target.checked })} className="h-4 w-4 accent-[#37e08a]" /> Approved resellers only
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="card-base flex flex-wrap items-center gap-4 p-5">
        <Button type="button" size="md" onClick={() => void save()} disabled={busy !== null}>
          <Save className="h-4 w-4" /> {busy === 'save' ? 'Saving…' : 'Save pricing profiles'}
        </Button>
        <span className="text-xs text-muted">Saving writes the settings row and logs an audit entry.</span>
        <div className="w-full"><Feedback message={feedback} /></div>
      </div>
    </div>
  );
}

/* ----------------------------- Homepage content --------------------------- */

export function HomepageAdmin({ initial }: { initial: HomepageContent }) {
  const { busy, feedback, run } = useAdminAction();
  const [form, setForm] = useState<HomepageContent>(initial);
  const set = (key: keyof HomepageContent, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const field = (key: keyof HomepageContent, label: string, hint?: string, maxLength?: number) => (
    <div>
      <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor={`hp-${key}`}>{label}</label>
      <input id={`hp-${key}`} className="input-base" value={form[key]} onChange={(event) => set(key, event.target.value)} maxLength={maxLength} />
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  );

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        void run('save', async () => {
          await adminApi('homepage', 'PATCH', form);
          return 'Homepage content saved. The public website updates without a redeploy.';
        });
      }}
    >
      <div className="card-base p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Globe2 className="h-4 w-4 text-brand" /> Hero & announcement</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field('announcement', 'Announcement bar (empty hides it)', 'Shown at the top of the homepage. Leave empty to hide.', 200)}
          {field('announcementHref', 'Announcement link', 'Internal path like /pricing or a full https:// link.', 300)}
          {field('heroEyebrow', 'Hero eyebrow', undefined, 120)}
          <span className="hidden sm:block" />
          {field('heroTitle', 'Hero heading — first line', undefined, 120)}
          {field('heroHighlight', 'Hero heading — highlighted line', undefined, 120)}
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="hp-heroDescription">Hero description</label>
            <textarea id="hp-heroDescription" className="input-base min-h-[90px] py-3 text-sm" value={form.heroDescription} onChange={(event) => set('heroDescription', event.target.value)} maxLength={600} />
          </div>
          {field('primaryCtaLabel', 'Primary button label', undefined, 40)}
          {field('primaryCtaHref', 'Primary button link', 'Internal path like /pricing.', 300)}
          {field('secondaryCtaLabel', 'Secondary button label', undefined, 40)}
          {field('secondaryCtaHref', 'Secondary button link', undefined, 300)}
        </div>
      </div>

      <div className="card-base p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-ink">SEO, contact &amp; footer</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field('seoTitle', 'SEO title', 'Shown in browser tabs and search results. Up to 70 characters.', 70)}
          {field('contactEmail', 'Contact email', undefined, 120)}
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="hp-seoDescription">SEO description</label>
            <textarea id="hp-seoDescription" className="input-base min-h-[70px] py-3 text-sm" value={form.seoDescription} onChange={(event) => set('seoDescription', event.target.value)} maxLength={180} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="hp-footerBlurb">Footer blurb</label>
            <textarea id="hp-footerBlurb" className="input-base min-h-[70px] py-3 text-sm" value={form.footerBlurb} onChange={(event) => set('footerBlurb', event.target.value)} maxLength={300} />
          </div>
        </div>
      </div>

      <div className="card-base flex flex-wrap items-center gap-4 p-5">
        <Button type="submit" size="md" disabled={busy !== null}>
          <Save className="h-4 w-4" /> {busy === 'save' ? 'Saving…' : 'Save homepage'}
        </Button>
        <span className="text-xs text-muted">Featured products, categories and pricing still come from the live catalog and pricing pages.</span>
        <div className="w-full"><Feedback message={feedback} /></div>
      </div>
    </form>
  );
}
