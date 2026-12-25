import 'server-only';
import type { Supplier, SupplierDriver } from '@prisma/client';

/**
 * Supplier adapter contract for VPS/RDP/dedicated providers.
 * Only drivers with verified official API documentation may implement automated calls.
 * Nothing here invents endpoints or simulates provisioning success.
 */
export interface SupplierProvisionAdapter {
  driver: SupplierDriver;
  mode: 'manual' | 'automated';
  /** Human-readable reason shown in admin/provisioning logs. */
  requirement?: string;
  provision: (serviceId: string) => Promise<void>;
}

const manualAdapter = (driver: SupplierDriver, requirement?: string): SupplierProvisionAdapter => ({
  driver,
  mode: 'manual',
  requirement,
  async provision() {
    return;
  },
});

/**
 * Datalix adapter placeholder. The official Datalix API specification and credentials were not
 * supplied, and endpoints must not be guessed. While this adapter is in manual mode, paid orders for
 * these products stay in PROVISIONING until an administrator enters the delivered server details.
 */
const datalixAdapter: SupplierProvisionAdapter = {
  driver: 'DATALIX',
  mode: 'manual',
  requirement: 'Datalix automated provisioning requires the official API documentation (base URL, auth scheme, create/suspend/terminate endpoints, request schemas) and merchant API credentials. Until supplied, Datalix orders are fulfilled manually.',
  async provision() {
    return;
  },
};

const customAdapter = (): SupplierProvisionAdapter => ({
  driver: 'CUSTOM',
  mode: 'manual',
  requirement: 'Custom supplier driver selected without an implementation. Register a verified adapter in src/lib/provisioning/adapters.ts or fulfil orders manually.',
  async provision() {
    return;
  },
});

export function getSupplierAdapter(supplier: Supplier | null): SupplierProvisionAdapter {
  if (!supplier) return manualAdapter('MANUAL', 'No supplier is linked to this service.');
  if (!supplier.isActive || !supplier.autoProvision) {
    return manualAdapter(supplier.driver, 'Supplier automation is disabled for this supplier; fulfil manually.');
  }
  switch (supplier.driver) {
    case 'MANUAL':
      return manualAdapter('MANUAL');
    case 'DATALIX':
      return datalixAdapter;
    case 'CUSTOM':
      return customAdapter();
    default:
      return manualAdapter(supplier.driver, 'Unknown supplier driver; fulfil manually.');
  }
}

/** Provider adapter registry for future automated supplier drivers. */
export const supplierAdapters: Partial<Record<SupplierDriver, SupplierProvisionAdapter>> = {
  MANUAL: manualAdapter('MANUAL'),
  DATALIX: datalixAdapter,
  CUSTOM: customAdapter(),
};
