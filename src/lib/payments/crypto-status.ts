/**
 * Shared mapping between crypto provider (NOWPayments) statuses and internal payment statuses.
 * Pure module (no server-only import) so webhooks, reconcilers, UI and tests use one source of truth.
 */

export type InternalPaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'EXPIRED' | 'UNDERPAID' | 'REFUNDED' | 'CANCELLED';

export interface CryptoStatusMapping {
  /** Internal status to store. PENDING means the payment is still in progress. SUCCESS means it may settle. */
  internal: InternalPaymentStatus | null;
  /** True when the order may be settled (only a fully confirmed payment). */
  settle: boolean;
  /** True when the payment cannot progress any more without a new attempt. */
  terminal: boolean;
  /** Human-readable label for dashboards and support. */
  label: string;
}

const LABELS: Record<string, string> = {
  waiting: 'Waiting for payment',
  confirming: 'Confirming on the blockchain',
  confirmed: 'Confirmed — awaiting final settlement',
  sending: 'Sending funds',
  finished: 'Confirmed',
  partially_paid: 'Partially paid',
  failed: 'Failed',
  expired: 'Expired',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
  unknown: 'Unknown',
};

/** Normalises provider status strings ("Canceled" / "CANCELLED" / " waiting "). */
export function normaliseProviderStatus(raw: unknown): string {
  const value = String(raw ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (value === 'canceled') return 'cancelled';
  if (value === 'partiallypaid' || value === 'partial_paid') return 'partially_paid';
  if (value === 'waiting_for_payment') return 'waiting';
  return value || 'unknown';
}

/** Maps a raw provider status to internal semantics. Unknown statuses never settle an order. */
export function mapCryptoStatus(raw: unknown): CryptoStatusMapping {
  const status = normaliseProviderStatus(raw);
  switch (status) {
    case 'finished':
      return { internal: 'SUCCESS', settle: true, terminal: false, label: LABELS.finished };
    case 'confirmed':
      return { internal: 'PENDING', settle: false, terminal: false, label: LABELS.confirmed };
    case 'waiting':
    case 'confirming':
    case 'sending':
      return { internal: 'PENDING', settle: false, terminal: false, label: LABELS[status] };
    case 'partially_paid':
      return { internal: 'UNDERPAID', settle: false, terminal: true, label: LABELS.partially_paid };
    case 'failed':
      return { internal: 'FAILED', settle: false, terminal: true, label: LABELS.failed };
    case 'expired':
      return { internal: 'EXPIRED', settle: false, terminal: true, label: LABELS.expired };
    case 'refunded':
      return { internal: 'REFUNDED', settle: false, terminal: true, label: LABELS.refunded };
    case 'cancelled':
      return { internal: 'CANCELLED', settle: false, terminal: true, label: LABELS.cancelled };
    default:
      return { internal: null, settle: false, terminal: false, label: LABELS.unknown };
  }
}

/** Label for any crypto provider status, for UI display. */
export function cryptoStatusLabel(raw: unknown): string {
  return mapCryptoStatus(raw).label;
}
