import net from 'node:net';

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // cloud metadata + link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a >= 224) return true; // multicast/reserved
  return false;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === 'metadata.google.internal' || host === 'metadata') return true;
  if (net.isIPv4(host)) return isPrivateIpv4(host);
  if (net.isIPv6(host)) {
    if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1') return true;
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return true;
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return false;
}

/**
 * Validates an administrator-supplied outbound base URL before any server-side request.
 * Blocks metadata endpoints, loopback and private networks unless ALLOW_PRIVATE_PANEL_HOSTS=true
 * is explicitly set (for a self-hosted panel on a private network).
 */
export function assertSafeOutboundUrl(raw: string, label = 'URL'): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new UnsafeUrlError(`${label} is not a valid URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new UnsafeUrlError(`${label} must use http or https.`);
  if (url.username || url.password) throw new UnsafeUrlError(`${label} must not contain credentials.`);
  if (url.hostname && isPrivateHost(url.hostname) && process.env.ALLOW_PRIVATE_PANEL_HOSTS !== 'true') {
    throw new UnsafeUrlError(`${label} points to a private or local address. Set ALLOW_PRIVATE_PANEL_HOSTS=true only if your provider panel is on a trusted private network.`);
  }
  return url;
}

export function normaliseSafeBaseUrl(raw: string, label = 'URL'): string {
  return assertSafeOutboundUrl(raw, label).toString().replace(/\/+$/, '');
}
