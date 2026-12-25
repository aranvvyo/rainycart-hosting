import crypto from 'node:crypto';

export { TICKET_DEPARTMENTS, TICKET_PRIORITIES } from './ticket-constants';

export function generateTicketNumber(): string {
  const now = new Date();
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TKT-${y}${m}${d}-${suffix}`;
}
