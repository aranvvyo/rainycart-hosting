import 'server-only';
import { getSetting, setSetting } from '../settings';

export type MaintenanceGateway = 'famgateway' | 'nowpayments';

export interface PaymentMaintenanceState {
  disabled: boolean;
  reason: string | null;
  updatedAt: string | null;
  updatedBy: { id: string; name: string; email: string } | null;
}

export interface PaymentMaintenanceMap {
  famgateway: PaymentMaintenanceState;
  nowpayments: PaymentMaintenanceState;
}

const SETTING_KEYS: Record<MaintenanceGateway, string> = {
  famgateway: 'payments.maintenance.famgateway',
  nowpayments: 'payments.maintenance.nowpayments',
};

export const GATEWAY_LABELS: Record<MaintenanceGateway, string> = {
  famgateway: 'INR Payments (UPI)',
  nowpayments: 'Crypto Payments',
};

export const CUSTOMER_MAINTENANCE_MESSAGE: Record<MaintenanceGateway, string> = {
  famgateway: 'INR payments are temporarily unavailable for maintenance. Existing invoices and confirmed payments are not affected. Please use another payment method or try again later.',
  nowpayments: 'Crypto payments are temporarily unavailable for maintenance. Existing invoices and confirmed payments are not affected. Please use another payment method or try again later.',
};

const EMPTY: PaymentMaintenanceState = { disabled: false, reason: null, updatedAt: null, updatedBy: null };

export function sanitizeMaintenance(raw: unknown): PaymentMaintenanceState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY };
  const row = raw as Record<string, unknown>;
  const by = row.updatedBy && typeof row.updatedBy === 'object' ? (row.updatedBy as Record<string, unknown>) : null;
  return {
    disabled: row.disabled === true,
    reason: typeof row.reason === 'string' && row.reason.trim() ? row.reason.trim().slice(0, 300) : null,
    updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : null,
    updatedBy:
      by && typeof by.id === 'string' && typeof by.name === 'string' && typeof by.email === 'string'
        ? { id: by.id, name: by.name, email: by.email }
        : null,
  };
}

export async function getGatewayMaintenance(gateway: MaintenanceGateway): Promise<PaymentMaintenanceState> {
  const raw = await getSetting<unknown>(SETTING_KEYS[gateway], EMPTY).catch(() => EMPTY);
  return sanitizeMaintenance(raw);
}

export async function getPaymentMaintenance(): Promise<PaymentMaintenanceMap> {
  const [famgateway, nowpayments] = await Promise.all([getGatewayMaintenance('famgateway'), getGatewayMaintenance('nowpayments')]);
  return { famgateway, nowpayments };
}

export async function isGatewayUnderMaintenance(gateway: MaintenanceGateway): Promise<boolean> {
  return (await getGatewayMaintenance(gateway)).disabled;
}

export async function setGatewayMaintenance(input: {
  gateway: MaintenanceGateway;
  disabled: boolean;
  reason: string;
  actor: { id: string; name: string; email: string };
}): Promise<{ before: PaymentMaintenanceState; after: PaymentMaintenanceState }> {
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 300) {
    throw new Error('A maintenance reason between 3 and 300 characters is required.');
  }
  const before = await getGatewayMaintenance(input.gateway);
  const after: PaymentMaintenanceState = {
    disabled: Boolean(input.disabled),
    reason,
    updatedAt: new Date().toISOString(),
    updatedBy: input.actor,
  };
  await setSetting(SETTING_KEYS[input.gateway], after);
  return { before, after };
}
