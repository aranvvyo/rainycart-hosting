'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Archive, ArrowRight, Boxes, Gamepad2, Image as ImageIcon, Layers, Plus, Search, Trash2, Upload } from 'lucide-react';
import { Badge, Button, ButtonLink, EmptyState } from '@/components/ui';
import { adminApi, Feedback, useAdminAction } from '@/components/admin/admin-kit';
import { useDebouncedValue } from '@/components/use-debounced-value';
import { BILLING_CYCLES } from '@/lib/constants';
import { DEFAULT_PRICING_TIERS } from '@/lib/pricing-tiers';
import { formatMoney, roundMoney } from '@/lib/format';

export interface ProductConfigRow { id: string; name: string; cpuCores: number; memoryMb: number; diskMb: number; bandwidthTb: number; priceDeltaUsd: number; isDefault: boolean }
export interface ProductAddonRow { id: string; name: string; description: string | null; priceUsd: number; isActive: boolean }
export interface ProductAdminRow {
  id: string; slug: string; name: string; category: string; tagline: string; description: string;
  basePriceUsd: number; setupFeeUsd: number; resellerPriceUsd: number | null; regionalPricing: Record<string, number>; fulfillment: string; supplierId: string | null; supplierCostUsd: number | null;
  pterodactylPanelId: string | null; pterodactylLocationId: number | null; pterodactylNestId: number | null; eggId: number | null;
  locations: string[]; operatingSystems: string[]; features: string[]; isActive: boolean; isFeatured: boolean; sortOrder: number;
  imageUrl: string | null; disabledTiers: string[];
  configurations: ProductConfigRow[]; addons: ProductAddonRow[];
}
export interface PanelOption { id: string; name: string; baseUrl: string; locations: { id: number; short: string; long: string }[]; nests: { id: number; name: string; eggs: { id: number; name: string }[] }[] }
export interface SupplierOption { id: string; name: string }

const CATEGORY_OPTIONS = ['RDP', 'LINUX_VPS', 'WINDOWS_VPS', 'DEDICATED', 'GAME_SERVER', 'MINECRAFT', 'CUSTOM'];
const CATEGORY_LABELS: Record<string, string> = { RDP: 'Windows RDP', LINUX_VPS: 'Linux VPS', WINDOWS_VPS: 'Windows VPS', DEDICATED: 'Dedicated Servers', GAME_SERVER: 'Game Servers', MINECRAFT: 'Minecraft Hosting', CUSTOM: 'Custom Solutions' };

/* ------------------------------ Product list ------------------------------ */

export function ProductsAdmin({ products, filterCategories }: { products: ProductAdminRow[]; filterCategories?: string[] }) {
  const router = useRouter();
  const { busy, feedback, run } = useAdminAction();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 300);
  const [category, setCategory] = useState('ALL');
  const rows = useMemo(() => {
    const term = debouncedQuery.trim().toLowerCase();
    return products.filter((product) => {
      if (filterCategories && !filterCategories.includes(product.category)) return false;
      if (category !== 'ALL' && product.category !== category) return false;
      if (!term) return true;
      return `${product.name} ${product.slug} ${product.tagline}`.toLowerCase().includes(term);
    });
  }, [products, debouncedQuery, category, filterCategories]);

  const archive = (product: ProductAdminRow) => {
    void run(`archive:${product.id}`, async () => {
      await adminApi(`products/${product.id}`, 'DELETE');
      return `${product.name} was archived. Existing orders and services keep working; the product is hidden from new checkouts.`;
    });
  };

  const categories = (filterCategories ?? CATEGORY_OPTIONS).filter((value) => products.some((product) => product.category === value));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input className="input-base pl-9" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search products" /></div>
        <select className="input-base h-10 w-auto text-xs" value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">
          <option value="ALL">All categories</option>
          {categories.map((value) => <option key={value} value={value}>{CATEGORY_LABELS[value] ?? value}</option>)}
        </select>
        <ButtonLink href="/admin/products/new" size="md" className="ml-auto"><Plus className="h-4 w-4" /> New product</ButtonLink>
      </div>
      <Feedback message={feedback} />
      {rows.length === 0 ? (
        <div className="card-base mt-4"><EmptyState icon={Boxes} title="No products found" description={products.length === 0 ? 'Create your first hosting product, set its price and configure its plans.' : 'Try a different search or category filter.'} action={<ButtonLink href="/admin/products/new" size="md"><Plus className="h-4 w-4" /> Create product</ButtonLink>} /></div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {rows.map((product) => (
            <article key={product.id} className="card-base flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/products/${product.id}`} className="truncate font-display text-base font-bold text-ink hover:text-brand">{product.name}</Link>
                    <Badge variant={product.isActive ? 'success' : 'neutral'}>{product.isActive ? 'Active' : 'Archived'}</Badge>
                    {product.isFeatured && <Badge variant="outline">Featured</Badge>}
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-muted">{product.slug}</p>
                </div>
                <Badge variant="outline">{CATEGORY_LABELS[product.category] ?? product.category}</Badge>
              </div>
              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">{product.tagline || product.description}</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">Base / mo</dt><dd className="mt-0.5 font-bold text-ink">{formatMoney(product.basePriceUsd, 'USD')}</dd></div>
                <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">Fulfilment</dt><dd className="mt-0.5 font-bold text-ink">{product.fulfillment}</dd></div>
                <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">Plans</dt><dd className="mt-0.5 font-bold text-ink">{product.configurations.length} config{product.configurations.length === 1 ? '' : 's'}</dd></div>
                <div className="rounded-lg border border-line bg-elevated/40 px-2.5 py-2"><dt className="text-[9px] font-bold uppercase tracking-wider text-muted">Supplier cost</dt><dd className="mt-0.5 font-bold text-ink">{product.supplierCostUsd === null ? '—' : formatMoney(product.supplierCostUsd, 'USD')}</dd></div>
              </dl>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                <Link href={`/admin/products/${product.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-bold text-brand-ink transition hover:bg-brand-strong">Edit product <ArrowRight className="h-3.5 w-3.5" /></Link>
                <Link href={`/checkout?product=${product.slug}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40">View checkout</Link>
                {product.isActive && (
                  <Button type="button" size="sm" variant="danger" onClick={() => archive(product)} disabled={busy !== null} className="ml-auto">
                    <Archive className="h-3.5 w-3.5" /> {busy === `archive:${product.id}` ? 'Archiving…' : 'Archive'}
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ----------------------------- Product editor ----------------------------- */

function linesToArray(value: string): string[] {
  return value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
}

export function ProductEditor({ product, panels, suppliers }: { product?: ProductAdminRow; panels: PanelOption[]; suppliers: SupplierOption[] }) {
  const router = useRouter();
  const { busy, feedback, run } = useAdminAction();
  const [form, setForm] = useState({
    slug: product?.slug ?? '',
    name: product?.name ?? '',
    category: product?.category ?? 'LINUX_VPS',
    tagline: product?.tagline ?? '',
    description: product?.description ?? '',
    basePriceUsd: product ? String(product.basePriceUsd) : '10',
    setupFeeUsd: product ? String(product.setupFeeUsd) : '0',
    resellerPriceUsd: product?.resellerPriceUsd !== null && product?.resellerPriceUsd !== undefined ? String(product.resellerPriceUsd) : '',
    regionalPricing: product ? Object.entries(product.regionalPricing ?? {}).map(([code, value]) => `${code}:${value}`).join('\n') : '',
    fulfillment: product?.fulfillment ?? 'MANUAL',
    supplierId: product?.supplierId ?? '',
    supplierCostUsd: product?.supplierCostUsd !== null && product?.supplierCostUsd !== undefined ? String(product.supplierCostUsd) : '',
    pterodactylPanelId: product?.pterodactylPanelId ?? '',
    pterodactylLocationId: product?.pterodactylLocationId ? String(product.pterodactylLocationId) : '',
    pterodactylNestId: product?.pterodactylNestId ? String(product.pterodactylNestId) : '',
    eggId: product?.eggId ? String(product.eggId) : '',
    locations: product?.locations.join('\n') ?? '',
    operatingSystems: product?.operatingSystems.join('\n') ?? '',
    features: product?.features.join('\n') ?? '',
    isActive: product?.isActive ?? true,
    isFeatured: product?.isFeatured ?? false,
    sortOrder: product ? String(product.sortOrder) : '0',
  });
  const [configForm, setConfigForm] = useState({ name: '', cpuCores: '1', memoryMb: '1024', diskMb: '20480', bandwidthTb: '2', priceDeltaUsd: '0', isDefault: false });
  const [addonForm, setAddonForm] = useState({ name: '', description: '', priceUsd: '5' });
  const [disabledTiers, setDisabledTiers] = useState<string[]>(product?.disabledTiers ?? []);
  const [imageState, setImageState] = useState<{ busy: boolean; error: string | null; message: string | null; version: string | null }>({ busy: false, error: null, message: null, version: product?.imageUrl ?? null });

  const uploadImage = async (file: File) => {
    if (!product) return;
    setImageState((current) => ({ ...current, busy: true, error: null, message: null }));
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Only JPEG, PNG and WebP images are accepted.');
      if (file.size > 2 * 1024 * 1024) throw new Error('Images must be 2 MB or smaller.');
      const body = new FormData();
      body.append('file', file);
      const response = await fetch(`/api/admin/products/${product.id}/image`, { method: 'POST', body });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.error || 'Could not upload the image.');
      setImageState({ busy: false, error: null, message: 'Product image updated.', version: data.data.imageUrl });
      router.refresh();
    } catch (error) {
      setImageState((current) => ({ ...current, busy: false, message: null, error: error instanceof Error ? error.message : 'Could not upload the image.' }));
    }
  };

  const removeImage = async () => {
    if (!product) return;
    setImageState((current) => ({ ...current, busy: true, error: null, message: null }));
    try {
      await adminApi(`products/${product.id}/image`, 'DELETE');
      setImageState({ busy: false, error: null, message: 'Product image removed.', version: null });
      router.refresh();
    } catch (error) {
      setImageState((current) => ({ ...current, busy: false, message: null, error: error instanceof Error ? error.message : 'Could not remove the image.' }));
    }
  };

  const selectedPanel = panels.find((panel) => panel.id === form.pterodactylPanelId);
  const nestedEggs = selectedPanel?.nests.find((nest) => String(nest.id) === form.pterodactylNestId)?.eggs ?? [];

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    void run('save', async () => {
      const payload: Record<string, unknown> = {
        slug: form.slug.trim(),
        name: form.name.trim(),
        category: form.category,
        tagline: form.tagline.trim(),
        description: form.description.trim(),
        basePriceUsd: Number(form.basePriceUsd),
        setupFeeUsd: Number(form.setupFeeUsd || 0),
        resellerPriceUsd: form.resellerPriceUsd.trim() === '' ? null : Number(form.resellerPriceUsd),
        regionalPricing: Object.fromEntries(form.regionalPricing.split(/[\n,]/).map((line) => line.split(':').map((part) => part.trim())).filter(([code, value]) => code && value && Number.isFinite(Number(value))).map(([code, value]) => [code.toUpperCase(), Number(value)])),
        fulfillment: form.fulfillment,
        supplierId: form.supplierId || null,
        supplierCostUsd: form.supplierCostUsd === '' ? null : Number(form.supplierCostUsd),
        pterodactylPanelId: form.pterodactylPanelId || null,
        pterodactylLocationId: form.pterodactylLocationId ? Number(form.pterodactylLocationId) : null,
        pterodactylNestId: form.pterodactylNestId ? Number(form.pterodactylNestId) : null,
        eggId: form.eggId ? Number(form.eggId) : null,
        locations: linesToArray(form.locations),
        operatingSystems: linesToArray(form.operatingSystems),
        features: linesToArray(form.features),
        isActive: form.isActive,
        isFeatured: form.isFeatured,
        sortOrder: Number(form.sortOrder || 0),
        disabledTiers,
      };
      if (form.fulfillment === 'PTERODACTYL' && (!form.pterodactylPanelId || !form.pterodactylLocationId || !form.eggId)) {
        throw new Error('Pterodactyl products need a panel, location and egg before customers can order them.');
      }
      if (!product) {
        const created = await adminApi<{ id: string }>('products', 'POST', payload);
        router.push(`/admin/products/${created.id}`);
        return 'Product created. Add at least one resource configuration below.';
      }
      await adminApi(`products/${product.id}`, 'PATCH', payload);
      return 'Product saved.';
    });
  };

  const addConfig = (event: React.FormEvent) => {
    event.preventDefault();
    if (!product) return;
    void run('config', async () => {
      await adminApi(`products/${product.id}/configurations`, 'POST', {
        name: configForm.name.trim(), cpuCores: Number(configForm.cpuCores), memoryMb: Math.round(Number(configForm.memoryMb)), diskMb: Math.round(Number(configForm.diskMb)), bandwidthTb: Math.round(Number(configForm.bandwidthTb)), priceDeltaUsd: Number(configForm.priceDeltaUsd), isDefault: configForm.isDefault,
      });
      setConfigForm({ name: '', cpuCores: '1', memoryMb: '1024', diskMb: '20480', bandwidthTb: '2', priceDeltaUsd: '0', isDefault: false });
      return 'Configuration added.';
    });
  };

  const addAddon = (event: React.FormEvent) => {
    event.preventDefault();
    if (!product) return;
    void run('addon', async () => {
      await adminApi(`products/${product.id}/addons`, 'POST', { name: addonForm.name.trim(), description: addonForm.description.trim() || null, priceUsd: Number(addonForm.priceUsd), isActive: true });
      setAddonForm({ name: '', description: '', priceUsd: '5' });
      return 'Add-on added.';
    });
  };

  const archive = () => {
    if (!product) return;
    void run('archive', async () => {
      await adminApi(`products/${product.id}`, 'DELETE');
      router.push('/admin/products');
      return 'Archived.';
    });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="card-base p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-display text-base font-bold text-ink">Product details</h2><p className="mt-0.5 text-xs text-muted">Base prices are stored in USD. Display currencies and settlement are calculated from the USD base price at checkout.</p></div>
          {product?.isActive && <Button type="button" variant="danger" size="sm" onClick={archive} disabled={busy !== null}><Archive className="h-3.5 w-3.5" /> Archive product</Button>}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-name">Name *</label><input id="p-name" className="input-base" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required minLength={2} maxLength={100} /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-slug">Slug *</label><input id="p-slug" className="input-base font-mono text-xs" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} required minLength={2} maxLength={60} /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-category">Category *</label><select id="p-category" className="input-base" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{CATEGORY_OPTIONS.map((value) => <option key={value} value={value}>{CATEGORY_LABELS[value]}</option>)}</select></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-fulfilment">Fulfilment *</label><select id="p-fulfilment" className="input-base" value={form.fulfillment} onChange={(event) => setForm({ ...form, fulfillment: event.target.value })}><option value="MANUAL">Manual (admin activates after setup)</option><option value="PTERODACTYL">Pterodactyl (automated)</option><option value="SUPPLIER">Supplier (requires verified API driver)</option></select></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-base">Base price per month (USD) *</label><input id="p-base" type="number" min={0} step="0.01" className="input-base" value={form.basePriceUsd} onChange={(event) => setForm({ ...form, basePriceUsd: event.target.value })} required /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-setup">Setup fee (USD)</label><input id="p-setup" type="number" min={0} step="0.01" className="input-base" value={form.setupFeeUsd} onChange={(event) => setForm({ ...form, setupFeeUsd: event.target.value })} /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-reseller">Reseller price per month (USD, optional)</label><input id="p-reseller" type="number" min={0} step="0.01" className="input-base" value={form.resellerPriceUsd} onChange={(event) => setForm({ ...form, resellerPriceUsd: event.target.value })} placeholder="Leave blank to use wholesale discount" /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-regional">Regional price overrides (one per line, e.g. INR:499)</label><textarea id="p-regional" className="input-base min-h-[46px] py-2 font-mono text-xs" value={form.regionalPricing} onChange={(event) => setForm({ ...form, regionalPricing: event.target.value })} placeholder={'INR:499\nEUR:9.99'} /></div>
          <div className="sm:col-span-2"><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-tagline">Tagline</label><input id="p-tagline" className="input-base" value={form.tagline} onChange={(event) => setForm({ ...form, tagline: event.target.value })} maxLength={200} /></div>
          <div className="sm:col-span-2"><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-desc">Description</label><textarea id="p-desc" className="input-base min-h-[100px] py-3" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={5000} /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-locations">Locations (one per line)</label><textarea id="p-locations" className="input-base min-h-[90px] py-2 font-mono text-xs" value={form.locations} onChange={(event) => setForm({ ...form, locations: event.target.value })} placeholder={'Mumbai, India\nSingapore'} /></div>
          <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-os">Operating systems / games (one per line)</label><textarea id="p-os" className="input-base min-h-[90px] py-2 font-mono text-xs" value={form.operatingSystems} onChange={(event) => setForm({ ...form, operatingSystems: event.target.value })} placeholder={'Ubuntu 24.04 LTS\nDebian 12'} /></div>
          <div className="sm:col-span-2"><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-features">Features (one per line)</label><textarea id="p-features" className="input-base min-h-[90px] py-2 font-mono text-xs" value={form.features} onChange={(event) => setForm({ ...form, features: event.target.value })} placeholder={'Dedicated IPv4\nFull root access'} /></div>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink"><Layers className="h-4 w-4 text-brand" /> Fulfilment mapping</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-supplier">Supplier</label><select id="p-supplier" className="input-base h-10 text-xs" value={form.supplierId} onChange={(event) => setForm({ ...form, supplierId: event.target.value })}><option value="">No supplier (direct infrastructure)</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></div>
            <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-cost">Supplier cost / month (USD)</label><input id="p-cost" type="number" min={0} step="0.01" className="input-base h-10 text-xs" value={form.supplierCostUsd} onChange={(event) => setForm({ ...form, supplierCostUsd: event.target.value })} placeholder="Used for profit estimates" /></div>
            <div className="sm:col-span-2 lg:col-span-2"><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-panel">Pterodactyl panel</label><select id="p-panel" className="input-base h-10 text-xs" value={form.pterodactylPanelId} onChange={(event) => setForm({ ...form, pterodactylPanelId: event.target.value, pterodactylLocationId: '', pterodactylNestId: '', eggId: '' })}><option value="">No panel</option>{panels.map((panel) => <option key={panel.id} value={panel.id}>{panel.name} ({panel.baseUrl})</option>)}</select></div>
            <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-loc">Panel location</label><select id="p-loc" className="input-base h-10 text-xs" value={form.pterodactylLocationId} onChange={(event) => setForm({ ...form, pterodactylLocationId: event.target.value })} disabled={!selectedPanel}><option value="">Select location</option>{selectedPanel?.locations.map((location) => <option key={location.id} value={location.id}>{location.short} — {location.long} (#{location.id})</option>)}</select></div>
            <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-nest">Nest</label><select id="p-nest" className="input-base h-10 text-xs" value={form.pterodactylNestId} onChange={(event) => setForm({ ...form, pterodactylNestId: event.target.value, eggId: '' })} disabled={!selectedPanel}><option value="">Select nest</option>{selectedPanel?.nests.map((nest) => <option key={nest.id} value={nest.id}>{nest.name} (#{nest.id})</option>)}</select></div>
            <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-egg">Egg</label><select id="p-egg" className="input-base h-10 text-xs" value={form.eggId} onChange={(event) => setForm({ ...form, eggId: event.target.value })} disabled={!nestedEggs.length}><option value="">Select egg</option>{nestedEggs.map((egg) => <option key={egg.id} value={egg.id}>{egg.name} (#{egg.id})</option>)}</select></div>
            <div><label className="mb-1.5 block text-xs font-bold text-ink" htmlFor="p-sort">Sort order</label><input id="p-sort" type="number" min={0} className="input-base h-10 text-xs" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} /></div>
          </div>
          {selectedPanel && selectedPanel.nests.length === 0 && <p className="mt-2 text-[11px] font-semibold text-warning">This panel has no synced nests or eggs yet. Run “Sync” in Pterodactyl Panels first.</p>}
          <div className="mt-5 rounded-xl border border-line bg-elevated/30 p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-ink"><ImageIcon className="h-4 w-4 text-brand" /> Product image</p>
            <p className="mt-0.5 text-[11px] text-muted">JPEG, PNG or WebP up to 2 MB. Shown in the admin catalogue and on the product card when customers view it.</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {imageState.version ? <img src={imageState.version} alt="Product preview" width={96} height={64} loading="lazy" decoding="async" className="h-16 w-24 rounded-lg border border-line object-cover" /> : <span className="flex h-16 w-24 items-center justify-center rounded-lg border border-dashed border-line text-[10px] text-muted">No image</span>}
              {product ? (
                <>
                  <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink transition hover:border-brand/40">
                    <Upload className="h-3.5 w-3.5 text-brand" /> {imageState.busy ? 'Uploading…' : imageState.version ? 'Change image' : 'Upload image'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={imageState.busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(file); event.target.value = ''; }} />
                  </label>
                  {imageState.version && (
                    <button type="button" onClick={() => void removeImage()} disabled={imageState.busy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 text-xs font-bold text-danger disabled:opacity-60"><Trash2 className="h-3.5 w-3.5" /> Remove</button>
                  )}
                </>
              ) : (
                <span className="text-[11px] text-muted">Save the product first, then upload an image.</span>
              )}
            </div>
            {imageState.error && <p className="mt-2 text-[11px] font-semibold text-danger" role="alert">{imageState.error}</p>}
            {imageState.message && <p className="mt-2 text-[11px] font-semibold text-brand" role="status">{imageState.message}</p>}
          </div>

          {product && (
            <div className="mt-5 rounded-xl border border-line bg-elevated/30 p-4">
              <p className="text-xs font-bold text-ink">Pricing profiles available for this product</p>
              <p className="mt-0.5 text-[11px] text-muted">Uncheck a profile to hide it at checkout for this product. The server rejects a disabled profile even if a request sends it directly.</p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                {DEFAULT_PRICING_TIERS.map((tier) => (
                  <label key={tier.id} className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                    <input type="checkbox" checked={!disabledTiers.includes(tier.id)} onChange={(event) => setDisabledTiers((current) => event.target.checked ? current.filter((id) => id !== tier.id) : Array.from(new Set([...current, tier.id]))) } className="h-4 w-4 accent-[#64E83D]" /> {tier.name}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[10px] text-muted">Save the product to apply changes.</p>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-6">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Active and visible in the store</label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={form.isFeatured} onChange={(event) => setForm({ ...form, isFeatured: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Featured on the homepage</label>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <Button type="submit" size="md" disabled={busy !== null}>{busy === 'save' ? 'Saving…' : product ? 'Save product' : 'Create product'}</Button>
          {product && <Link href={`/checkout?product=${product.slug}`} className="text-xs font-bold text-brand hover:underline">Preview checkout</Link>}
        </div>
        <Feedback message={feedback} />
      </form>

      {product && (
        <>
          <div className="card-base p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink"><Layers className="h-4 w-4 text-brand" /> Resource configurations</h2>
            <p className="mt-1 text-xs text-muted">Customers choose one configuration at checkout. The price is the product base price plus the price delta below. At least one configuration is needed before ordering opens.</p>
            {product.configurations.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead><tr className="border-b border-line text-[10px] font-bold uppercase tracking-wider text-muted"><th className="px-2 py-2">Name</th><th className="px-2 py-2">CPU</th><th className="px-2 py-2">RAM</th><th className="px-2 py-2">Disk</th><th className="px-2 py-2">Bandwidth</th><th className="px-2 py-2">Delta</th><th className="px-2 py-2">Monthly</th><th className="px-2 py-2" /></tr></thead>
                  <tbody>
                    {product.configurations.map((config) => (
                      <tr key={config.id} className="border-b border-line/60 last:border-0">
                        <td className="px-2 py-2.5 font-bold text-ink">{config.name} {config.isDefault && <Badge variant="success" className="ml-1 px-1.5 py-0.5">Default</Badge>}</td>
                        <td className="px-2 py-2.5 text-muted">{config.cpuCores} vCPU</td>
                        <td className="px-2 py-2.5 text-muted">{config.memoryMb} MB</td>
                        <td className="px-2 py-2.5 text-muted">{config.diskMb} MB</td>
                        <td className="px-2 py-2.5 text-muted">{config.bandwidthTb} TB</td>
                        <td className="px-2 py-2.5 text-muted">{config.priceDeltaUsd >= 0 ? '+' : '−'}{formatMoney(Math.abs(config.priceDeltaUsd), 'USD')}</td>
                        <td className="px-2 py-2.5 font-bold text-ink">{formatMoney(roundMoney(product.basePriceUsd + config.priceDeltaUsd), 'USD')}</td>
                        <td className="px-2 py-2.5 text-right"><button type="button" className="text-danger hover:underline" disabled={busy !== null} onClick={() => void run(`delcfg:${config.id}`, async () => { await adminApi(`configurations/${config.id}`, 'DELETE'); return 'Configuration removed.'; })} aria-label={`Delete configuration ${config.name}`}><Trash2 className="h-3.5 w-3.5" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="mt-3 rounded-xl border border-dashed border-warning/40 bg-warning/5 px-4 py-4 text-xs text-warning">No configurations yet. Checkout stays closed for this product until you add one.</p>}
            <form onSubmit={addConfig} className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-7 lg:items-end">
              <div className="lg:col-span-2"><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="cfg-name">Plan name</label><input id="cfg-name" className="input-base h-9 text-xs" value={configForm.name} onChange={(event) => setConfigForm({ ...configForm, name: event.target.value })} required placeholder="Starter / 4 GB" /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="cfg-cpu">vCPU</label><input id="cfg-cpu" type="number" min={0.25} step="0.25" className="input-base h-9 text-xs" value={configForm.cpuCores} onChange={(event) => setConfigForm({ ...configForm, cpuCores: event.target.value })} required /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="cfg-ram">RAM (MB)</label><input id="cfg-ram" type="number" min={128} step="128" className="input-base h-9 text-xs" value={configForm.memoryMb} onChange={(event) => setConfigForm({ ...configForm, memoryMb: event.target.value })} required /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="cfg-disk">Disk (MB)</label><input id="cfg-disk" type="number" min={128} step="1024" className="input-base h-9 text-xs" value={configForm.diskMb} onChange={(event) => setConfigForm({ ...configForm, diskMb: event.target.value })} required /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="cfg-bw">Bandwidth (TB)</label><input id="cfg-bw" type="number" min={1} className="input-base h-9 text-xs" value={configForm.bandwidthTb} onChange={(event) => setConfigForm({ ...configForm, bandwidthTb: event.target.value })} required /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="cfg-delta">Delta (USD)</label><input id="cfg-delta" type="number" step="0.01" className="input-base h-9 text-xs" value={configForm.priceDeltaUsd} onChange={(event) => setConfigForm({ ...configForm, priceDeltaUsd: event.target.value })} required /></div>
              <div className="flex items-center gap-3 lg:col-span-7">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink"><input type="checkbox" checked={configForm.isDefault} onChange={(event) => setConfigForm({ ...configForm, isDefault: event.target.checked })} className="h-4 w-4 accent-[#64E83D]" /> Default configuration</label>
                <Button type="submit" size="sm" disabled={busy !== null}><Plus className="h-3.5 w-3.5" /> {busy === 'config' ? 'Adding…' : 'Add configuration'}</Button>
              </div>
            </form>
          </div>

          <div className="card-base p-5 sm:p-6">
            <h2 className="font-display text-base font-bold text-ink">Add-ons</h2>
            <p className="mt-1 text-xs text-muted">Optional extras priced per month in USD and added to the order total.</p>
            {product.addons.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {product.addons.map((addon) => (
                  <li key={addon.id} className="flex items-center gap-3 rounded-xl border border-line bg-elevated/40 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1"><p className="text-xs font-bold text-ink">{addon.name} <span className="ml-1 font-normal text-brand">{formatMoney(addon.priceUsd, 'USD')}/mo</span></p>{addon.description && <p className="mt-0.5 text-[11px] text-muted">{addon.description}</p>}</div>
                    <button type="button" className="text-danger hover:underline" disabled={busy !== null} onClick={() => void run(`deladdon:${addon.id}`, async () => { await adminApi(`addons/${addon.id}`, 'DELETE'); return 'Add-on removed.'; })} aria-label={`Delete add-on ${addon.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-xs text-muted">No add-ons yet.</p>}
            <form onSubmit={addAddon} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_1.5fr_120px_auto] sm:items-end">
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="addon-name">Name</label><input id="addon-name" className="input-base h-9 text-xs" value={addonForm.name} onChange={(event) => setAddonForm({ ...addonForm, name: event.target.value })} required placeholder="Extra 20 GB backup" /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="addon-desc">Description</label><input id="addon-desc" className="input-base h-9 text-xs" value={addonForm.description} onChange={(event) => setAddonForm({ ...addonForm, description: event.target.value })} maxLength={300} /></div>
              <div><label className="mb-1 block text-[11px] font-bold text-ink" htmlFor="addon-price">Price (USD/mo)</label><input id="addon-price" type="number" min={0} step="0.01" className="input-base h-9 text-xs" value={addonForm.priceUsd} onChange={(event) => setAddonForm({ ...addonForm, priceUsd: event.target.value })} required /></div>
              <Button type="submit" size="sm" variant="secondary" disabled={busy !== null}><Plus className="h-3.5 w-3.5" /> {busy === 'addon' ? 'Adding…' : 'Add add-on'}</Button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}

export { BILLING_CYCLES, Gamepad2 };
