'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bitcoin, CreditCard, RefreshCw, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui';
import { ActionButton, Feedback, adminApi, useAdminAction } from '@/components/admin/admin-kit';
import { formatDateTime } from '@/lib/format';

type Gateway = 'famgateway' | 'nowpayments';

interface MaintenanceState {
  disabled: boolean;
  reason: string | null;
  updatedAt: string | null;
  updatedBy: { id: string; name: string; email: string } | null;
}

interface MaintenancePayload {
  maintenance: Record<Gateway, MaintenanceState>;
  providers: Record<Gateway, { enabled: boolean; configured: boolean; ipnConfigured?: boolean }>;
}

const META: Record<Gateway, { title: string; subtitle: string; icon: typeof CreditCard }> = {
  famgateway: { title: 'INR Payments', subtitle: 'UPI through FamGateway', icon: CreditCard },
  nowpayments: { title: 'Crypto Payments', subtitle: 'Cryptocurrency through NOWPayments', icon: Bitcoin },
};

function GatewayCard({ gateway, state, provider, onChanged }: { gateway: Gateway; state: MaintenanceState; provider: MaintenancePayload['providers'][Gateway]; onChanged: () => Promise<void> | void }) {
  const { busy, feedback, run } = useAdminAction();
  const [reason, setReason] = useState('');
  const meta = META[gateway];
  const Icon = meta.icon;
  const nextDisabled = !state.disabled;
  const providerUsable = provider.enabled && provider.configured;

  return (
    <section className="card-base p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-elevated text-brand"><Icon className="h-5 w-5" /></span>
          <div>
            <h2 className="font-display text-base font-bold text-ink">{meta.title}</h2>
            <p className="mt-0.5 text-xs text-muted">{meta.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={state.disabled ? 'danger' : 'success'}>{state.disabled ? 'Maintenance ON' : 'Available'}</Badge>
          <Badge variant={providerUsable ? 'success' : 'warning'}>{providerUsable ? 'Provider enabled' : 'Provider off or not configured'}</Badge>
        </div>
      </div>

      <dl className="mt-4 grid gap-2 rounded-xl border border-line bg-elevated/40 p-3.5 text-[11px] sm:grid-cols-2">
        <div><dt className="font-bold uppercase tracking-wider text-muted">Current availability</dt><dd className="mt-0.5 font-bold text-ink">{state.disabled ? 'Disabled for maintenance' : providerUsable ? 'Available at checkout' : 'Unavailable (provider not enabled)'}</dd></div>
        <div><dt className="font-bold uppercase tracking-wider text-muted">Reason for maintenance</dt><dd className="mt-0.5 font-bold text-ink">{state.reason || '—'}</dd></div>
        <div><dt className="font-bold uppercase tracking-wider text-muted">Last status change</dt><dd className="mt-0.5 font-bold text-ink">{state.updatedAt ? formatDateTime(state.updatedAt) : 'No change recorded'}</dd></div>
        <div><dt className="font-bold uppercase tracking-wider text-muted">Changed by</dt><dd className="mt-0.5 font-bold text-ink">{state.updatedBy ? `${state.updatedBy.name} (${state.updatedBy.email})` : '—'}</dd></div>
      </dl>

      <div className="mt-4 space-y-2.5">
        <label className="block text-[11px] font-bold text-ink" htmlFor={`reason-${gateway}`}>Reason for this change *</label>
        <textarea
          id={`reason-${gateway}`}
          className="input-base min-h-[74px] py-2.5 text-sm"
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={state.disabled ? 'Provider maintenance complete; services checked.' : 'Scheduled provider maintenance.'}
        />
        <ActionButton
          size="lg"
          variant={nextDisabled ? 'danger' : 'primary'}
          busy={busy === 'toggle'}
          disabled={reason.trim().length < 3}
          confirmText={nextDisabled ? `Disable ${meta.title}? Checkout will hide and the server will reject new invoices for this method.` : `Enable ${meta.title}? Checkout will offer this method again only if the provider is enabled and configured.`}
          onClick={() =>
            run('toggle', async () => {
              await adminApi(`payment-maintenance/${gateway}`, 'POST', { disabled: nextDisabled, reason: reason.trim(), confirm: true });
              setReason('');
              await onChanged();
              return nextDisabled ? `${meta.title} disabled for maintenance.` : `${meta.title} enabled.`;
            })
          }
        >
          {nextDisabled ? <Wrench className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
          {nextDisabled ? 'Disable payments' : 'Enable payments'}
        </ActionButton>
        {reason.trim().length < 3 && <p className="text-[11px] text-muted">A reason of at least 3 characters is required. The change is audit-logged with old and new values.</p>}
      </div>
      <Feedback message={feedback} />
    </section>
  );
}

export function PaymentMaintenanceAdmin() {
  const [data, setData] = useState<MaintenancePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await adminApi<MaintenancePayload>('payment-maintenance', 'GET'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payment maintenance status.');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs font-semibold text-danger">{error}</p>;
  if (!data) return <div className="h-48 animate-pulse rounded-2xl bg-elevated" />;

  return (
    <div className="space-y-6">
      {data.maintenance.famgateway.disabled || data.maintenance.nowpayments.disabled ? (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs leading-relaxed text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Maintenance is active:{' '}
            {[data.maintenance.famgateway.disabled ? 'INR Payments' : null, data.maintenance.nowpayments.disabled ? 'Crypto Payments' : null].filter(Boolean).join(' and ')}.
            Existing invoices and confirmed payments are preserved. Other methods work normally.
          </span>
        </div>
      ) : (
        <div role="status" className="rounded-2xl border border-line bg-elevated/40 px-4 py-3 text-xs text-muted">Both payment methods are currently available when their provider is enabled and configured.</div>
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        <GatewayCard gateway="famgateway" state={data.maintenance.famgateway} provider={data.providers.famgateway} onChanged={load} />
        <GatewayCard gateway="nowpayments" state={data.maintenance.nowpayments} provider={data.providers.nowpayments} onChanged={load} />
      </div>
      <p className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[11px] leading-relaxed text-muted shadow-soft">
        These controls are enforced on the server in the payment API and in checkout rendering. Disabling a method stops new invoices for that method only, hides the checkout option, and shows a customer-safe maintenance message. Existing invoices, payment history and confirmed transactions are not changed. The state is stored in the database so every server instance reads the same value.
      </p>
    </div>
  );
}
