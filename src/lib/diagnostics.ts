import 'server-only';
import { decryptSecret } from './crypto';
import { prisma } from './prisma';
import { getFamGatewayConfig, getNowPaymentsConfig } from './settings';
import { getEmailApiBaseUrl, getEmailConfig, sendTestEmail, type SendEmailResult } from './email';

export const DIAGNOSTIC_TARGETS = ['famgateway', 'nowpayments', 'pterodactyl', 'email'] as const;
export type DiagnosticTarget = (typeof DIAGNOSTIC_TARGETS)[number];
export type DiagnosticStatus = 'ok' | 'warning' | 'failed' | 'not_configured';

export interface DiagnosticCheck {
  name: string;
  status: DiagnosticStatus;
  message: string;
  httpStatus: number | null;
  durationMs: number;
}

export interface DiagnosticTargetResult {
  target: DiagnosticTarget;
  enabled: boolean | null;
  configured: boolean;
  ok: boolean;
  checks: DiagnosticCheck[];
}

export interface DiagnosticsReport {
  ranAt: string;
  readOnly: true;
  note: string;
  results: DiagnosticTargetResult[];
}

interface ProbeResult {
  reachable: boolean;
  ok: boolean;
  status: number | null;
  json: unknown;
  text: string;
  durationMs: number;
  error?: string;
}

const READ_ONLY_NOTE =
  'Read-only diagnostics only. No payment is created or charged, no order is paid, no server or user is created, provisioned, suspended or changed, and no email is sent.';

async function probe(url: string, headers: Record<string, string>, timeoutMs = 12000): Promise<ProbeResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...headers },
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await response.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return {
      reachable: true,
      ok: response.ok,
      status: response.status,
      json,
      text: text.slice(0, 2000),
      durationMs: Date.now() - started,
    };
  } catch (error) {
    const err = error as Error & { cause?: { code?: string; message?: string } };
    let message: string;
    if (err?.name === 'AbortError') {
      message = `Request timed out after ${timeoutMs} ms.`;
    } else {
      const cause = err?.cause;
      const causeParts = [cause?.code, cause?.message && cause.message !== err?.message ? cause.message : null].filter(Boolean);
      message = `Network error: ${err?.message || 'request failed'}${causeParts.length ? ` (${causeParts.join(': ')})` : ''}`;
    }
    return {
      reachable: false,
      ok: false,
      status: null,
      json: null,
      text: '',
      durationMs: Date.now() - started,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

function redact(message: string, secrets: Array<string | null | undefined>): string {
  let result = message;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) result = result.split(secret).join('[redacted]');
  }
  return result.slice(0, 600);
}

function extractProviderMessage(json: unknown, fallback: string): string {
  if (typeof json === 'string' && json.trim()) return json.trim().slice(0, 500);
  if (!json || typeof json !== 'object') return fallback;
  const body = json as Record<string, unknown>;
  if (Array.isArray(body.errors) && body.errors.length > 0) {
    const parts = body.errors.map((entry) => {
      if (typeof entry === 'string') return entry;
      if (entry && typeof entry === 'object') {
        const item = entry as Record<string, unknown>;
        const value = item.detail ?? item.message ?? item.code ?? item.title;
        return typeof value === 'string' ? value : '';
      }
      return '';
    });
    const joined = parts.filter(Boolean).join('; ');
    if (joined) return joined.slice(0, 500);
  }
  for (const key of ['message', 'error', 'error_description', 'detail']) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 500);
    if (value && typeof value === 'object') {
      const nested = extractProviderMessage(value, '');
      if (nested) return nested;
    }
  }
  return fallback;
}

function responseDetail(result: ProbeResult, fallback: string): string {
  const fromJson = extractProviderMessage(result.json, '');
  if (fromJson) return fromJson;
  const text = result.text.trim();
  if (text && !text.startsWith('<')) return text.slice(0, 300);
  return fallback;
}

function httpFailureMessage(label: string, result: ProbeResult, fallback: string): string {
  if (!result.reachable) return result.error || `${label} could not be reached.`;
  const detail = responseDetail(result, fallback);
  return `${label} returned HTTP ${result.status}: ${detail}`;
}

function isAuthFailure(status: number | null): boolean {
  return status === 401 || status === 403;
}

function check(
  name: string,
  status: DiagnosticStatus,
  message: string,
  httpStatus: number | null = null,
  durationMs = 0
): DiagnosticCheck {
  return { name, status, message, httpStatus, durationMs };
}

function targetResult(
  target: DiagnosticTarget,
  options: { enabled: boolean | null; configured: boolean; checks: DiagnosticCheck[] }
): DiagnosticTargetResult {
  const ok = options.checks.length > 0 && options.checks.every((entry) => entry.status === 'ok' || entry.status === 'warning');
  return { target, enabled: options.enabled, configured: options.configured, ok, checks: options.checks };
}

async function checkFamGateway(): Promise<DiagnosticTargetResult> {
  const config = await getFamGatewayConfig();
  if (!config.apiKey) {
    return targetResult('famgateway', {
      enabled: config.enabled,
      configured: false,
      checks: [
        check(
          'api_key',
          'not_configured',
          'FamGateway API key is not configured. Save the merchant API key in Admin → Payment Gateways.'
        ),
      ],
    });
  }
  const url = `https://famgateway.in/api/verify-order.php?order_id=${encodeURIComponent(`diagnostic-probe-${Date.now()}`)}`;
  const result = await probe(url, { 'X-Api-Key': config.apiKey });
  if (!result.reachable) {
    return targetResult('famgateway', {
      enabled: config.enabled,
      configured: true,
      checks: [check('api_key', 'failed', redact(result.error || 'Could not reach FamGateway.', [config.apiKey]), null, result.durationMs)],
    });
  }
  const status = result.status ?? 0;
  if (isAuthFailure(status)) {
    const message = httpFailureMessage('FamGateway rejected the API key', result, `HTTP ${status}`);
    return targetResult('famgateway', {
      enabled: config.enabled,
      configured: true,
      checks: [
        check(
          'api_key',
          'failed',
          redact(`${message}. Check the merchant API key in Admin → Payment Gateways.`, [config.apiKey]),
          status,
          result.durationMs
        ),
      ],
    });
  }
  if (status === 429) {
    const message = httpFailureMessage('FamGateway rate-limited the diagnostic request', result, 'Too many requests');
    return targetResult('famgateway', {
      enabled: config.enabled,
      configured: true,
      checks: [check('api_key', 'failed', redact(message, [config.apiKey]), status, result.durationMs)],
    });
  }
  if (status >= 500) {
    const message = httpFailureMessage('FamGateway service error', result, 'Provider server error');
    return targetResult('famgateway', {
      enabled: config.enabled,
      configured: true,
      checks: [check('api_key', 'failed', redact(message, [config.apiKey]), status, result.durationMs)],
    });
  }
  const detail = responseDetail(result, '');
  const suffix = config.enabled ? '' : ' FamGateway checkout is currently disabled in Admin → Payment Gateways.';
  return targetResult('famgateway', {
    enabled: config.enabled,
    configured: true,
    checks: [
      check(
        'api_key',
        config.enabled ? 'ok' : 'warning',
        redact(
          `FamGateway API key was accepted (read-only verify-order probe returned HTTP ${status}${detail ? `: ${detail}` : ''}).${suffix}`,
          [config.apiKey]
        ),
        status,
        result.durationMs
      ),
    ],
  });
}

async function checkNowPayments(): Promise<DiagnosticTargetResult> {
  const config = await getNowPaymentsConfig();
  const checks: DiagnosticCheck[] = [];
  if (!config.apiKey) {
    checks.push(
      check('api_key', 'not_configured', 'NOWPayments API key is not configured. Save it in Admin → Cryptocurrency.')
    );
  } else {
    const result = await probe('https://api.nowpayments.io/v1/currencies', { 'x-api-key': config.apiKey });
    if (!result.reachable) {
      checks.push(
        check('api_key', 'failed', redact(result.error || 'Could not reach NOWPayments.', [config.apiKey]), null, result.durationMs)
      );
    } else {
      const status = result.status ?? 0;
      if (isAuthFailure(status)) {
        const message = httpFailureMessage('NOWPayments rejected the API key', result, `HTTP ${status}`);
        checks.push(
          check(
            'api_key',
            'failed',
            redact(`${message}. Check the API key in Admin → Cryptocurrency.`, [config.apiKey]),
            status,
            result.durationMs
          )
        );
      } else if (status === 429) {
        const message = httpFailureMessage('NOWPayments rate-limited the diagnostic request', result, 'Too many requests');
        checks.push(check('api_key', 'failed', redact(message, [config.apiKey]), status, result.durationMs));
      } else if (status >= 500) {
        const message = httpFailureMessage('NOWPayments service error', result, 'Provider server error');
        checks.push(check('api_key', 'failed', redact(message, [config.apiKey]), status, result.durationMs));
      } else if (result.ok) {
        const suffix = config.enabled ? '' : ' NOWPayments checkout is currently disabled in Admin → Cryptocurrency.';
        checks.push(
          check(
            'api_key',
            config.enabled ? 'ok' : 'warning',
            redact(`NOWPayments API key was accepted (read-only currencies probe returned HTTP ${status}).${suffix}`, [config.apiKey]),
            status,
            result.durationMs
          )
        );
      } else {
        const message = httpFailureMessage('NOWPayments rejected the API key probe', result, `HTTP ${status}`);
        checks.push(check('api_key', 'failed', redact(message, [config.apiKey]), status, result.durationMs));
      }
    }
  }
  if (!config.ipnSecret) {
    checks.push(
      check('ipn_secret', 'not_configured', 'NOWPayments IPN secret is not configured. Save it in Admin → Cryptocurrency so webhooks can be verified.')
    );
  } else {
    checks.push(
      check(
        'ipn_secret',
        'warning',
        'IPN secret is saved, but a read-only check cannot verify it. Send a test IPN to validate the secret.',
        null,
        0
      )
    );
  }
  return targetResult('nowpayments', {
    enabled: config.enabled,
    configured: Boolean(config.apiKey && config.ipnSecret),
    checks,
  });
}

async function checkEmail(): Promise<DiagnosticTargetResult> {
  const config = getEmailConfig();
  if (config.provider === 'console') {
    return targetResult('email', {
      enabled: true,
      configured: true,
      checks: [
        check(
          'configuration',
          'warning',
          'EMAIL_PROVIDER=console: messages are written to server logs only. No email is sent. Do not use this for public customer email delivery.'
        ),
      ],
    });
  }
  const apiKey = config.apiKey;
  if (!config.configured || !apiKey) {
    return targetResult('email', {
      enabled: false,
      configured: false,
      checks: [
        check(
          'configuration',
          'not_configured',
          config.reason || 'Email is not configured. Set EMAIL_PROVIDER=resend, EMAIL_API_KEY and EMAIL_FROM in Vercel.'
        ),
      ],
    });
  }
  const from = config.from;
  const domain = config.fromDomain;
  if (config.sandboxSender) {
    return targetResult('email', {
      enabled: true,
      configured: true,
      checks: [
        check(
          'sender',
          'warning',
          'EMAIL_FROM uses the Resend sandbox address onboarding@resend.dev. It can only deliver to the Resend account owner. Set EMAIL_FROM to a sender on a verified domain before public customer email delivery.'
        ),
      ],
    });
  }
  const result = await probe(`${getEmailApiBaseUrl()}/domains`, { Authorization: `Bearer ${apiKey}` });
  if (!result.reachable) {
    return targetResult('email', {
      enabled: true,
      configured: true,
      checks: [check('api_key', 'failed', redact(result.error || 'Could not reach Resend.', [apiKey]), null, result.durationMs)],
    });
  }
  const status = result.status ?? 0;
  if (!result.ok) {
    const detail = responseDetail(result, `HTTP ${status}`);
    const extra = status === 401 && /restricted/i.test(detail) ? ' This may be a sending-only Resend key, which cannot list domains.' : '';
    return targetResult('email', {
      enabled: true,
      configured: true,
      checks: [
        check(
          'api_key',
          'failed',
          redact(`Resend returned HTTP ${status}: ${detail}.${extra}`, [apiKey]),
          status,
          result.durationMs
        ),
      ],
    });
  }
  const body = (result.json ?? {}) as { data?: Array<{ name?: string; status?: string }> };
  const domains = Array.isArray(body.data) ? body.data : [];
  const matched = domains.find((entry) => String(entry.name ?? '').toLowerCase() === domain);
  const suffix = ' No test email was sent.';
  if (!matched) {
    return targetResult('email', {
      enabled: true,
      configured: true,
      checks: [
        check(
          'sender',
          'warning',
          redact(
            `Resend API key was accepted (HTTP ${status}), but sender domain "${domain}" is not in this Resend account's domains list. Add and verify the domain, or change EMAIL_FROM.${suffix}`,
            [apiKey]
          ),
          status,
          result.durationMs
        ),
      ],
    });
  }
  if (String(matched.status ?? '').toLowerCase() !== 'verified') {
    return targetResult('email', {
      enabled: true,
      configured: true,
      checks: [
        check(
          'sender',
          'warning',
          redact(
            `Resend API key was accepted (HTTP ${status}), but sender domain "${domain}" is not verified (status: ${matched.status || 'unknown'}).${suffix}`,
            [apiKey]
          ),
          status,
          result.durationMs
        ),
      ],
    });
  }
  return targetResult('email', {
    enabled: true,
    configured: true,
    checks: [
      check(
        'api_key',
        'ok',
        redact(`Resend API key was accepted and sender domain "${domain}" is verified (HTTP ${status}).${suffix}`, [apiKey]),
        status,
        result.durationMs
      ),
    ],
  });
}

/** Sends a real test email after an administrator explicitly asks for it. */
export async function runTestEmail(to: string, senderName?: string): Promise<{ to: string; result: SendEmailResult }> {
  const result = await sendTestEmail(to, senderName);
  return { to, result };
}

async function checkPterodactyl(): Promise<DiagnosticTargetResult> {
  const panels = await prisma.pterodactylPanel.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      name: true,
      baseUrl: true,
      isActive: true,
      applicationKeyEncrypted: true,
      clientKeyEncrypted: true,
    },
  });
  if (panels.length === 0) {
    return targetResult('pterodactyl', {
      enabled: null,
      configured: false,
      checks: [check('panels', 'not_configured', 'No Pterodactyl panel is configured. Add one in Admin → Pterodactyl Panels.')],
    });
  }

  const checks: DiagnosticCheck[] = [];
  let configured = false;
  let allEnabled = true;
  let anyApplicationOk = false;

  for (const panel of panels) {
    const prefix = `[${panel.name}]`;
    if (!panel.isActive) allEnabled = false;
    let baseUrl = panel.baseUrl.trim().replace(/\/+$/, '');
    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('unsupported protocol');
    } catch {
      checks.push(check(`${prefix} url`, 'failed', `Panel URL is invalid: "${panel.baseUrl}". Use a full http:// or https:// URL.`));
      continue;
    }

    // Application API key (required for provisioning checks).
    if (!panel.applicationKeyEncrypted) {
      checks.push(
        check(
          `${prefix} application_key`,
          'not_configured',
          'This panel has no Application API key configured. Save one in Admin → Pterodactyl Panels.'
        )
      );
    } else {
      let applicationKey: string | null = null;
      try {
        applicationKey = decryptSecret(panel.applicationKeyEncrypted);
      } catch {
        checks.push(
          check(
            `${prefix} application_key`,
            'failed',
            'The stored Application API key could not be decrypted. Re-save the panel credentials.'
          )
        );
      }
      if (applicationKey) {
        configured = true;
        const result = await probe(`${baseUrl}/api/application/servers?per_page=1`, {
          Authorization: `Bearer ${applicationKey}`,
        });
        if (!result.reachable) {
          checks.push(
            check(
              `${prefix} application_key`,
              'failed',
              redact(result.error || 'Could not reach the Pterodactyl panel. Check the panel URL and network.', [applicationKey]),
              null,
              result.durationMs
            )
          );
        } else if (result.ok) {
          anyApplicationOk = true;
          checks.push(
            check(
              `${prefix} application_key`,
              panel.isActive ? 'ok' : 'warning',
              `Application API connection is healthy (HTTP ${result.status}).${panel.isActive ? '' : ' This panel is disabled in Admin.'}`,
              result.status,
              result.durationMs
            )
          );
        } else {
          const status = result.status ?? 0;
          const detail = responseDetail(result, `HTTP ${status}`);
          const hint =
            status === 401 || status === 403
              ? ' Check the Application API key and its permissions.'
              : status === 404
                ? ' Check the panel URL and confirm the Application API is enabled.'
                : '';
          checks.push(
            check(
              `${prefix} application_key`,
              'failed',
              redact(`Pterodactyl returned HTTP ${status}: ${detail}.${hint}`, [applicationKey]),
              status,
              result.durationMs
            )
          );
        }
      }
    }

    // Client API key is optional; it enables power, console, metrics and sync.
    if (!panel.clientKeyEncrypted) {
      checks.push(
        check(
          `${prefix} client_key`,
          'warning',
          'No Client API key saved. Power, console, live metrics and service sync stay disabled.'
        )
      );
    } else {
      let clientKey: string | null = null;
      try {
        clientKey = decryptSecret(panel.clientKeyEncrypted);
      } catch {
        checks.push(
          check(
            `${prefix} client_key`,
            'failed',
            'The stored Client API key could not be decrypted. Re-save the panel credentials.'
          )
        );
      }
      if (clientKey) {
        configured = true;
        const result = await probe(`${baseUrl}/api/client/account`, { Authorization: `Bearer ${clientKey}` });
        if (!result.reachable) {
          checks.push(
            check(
              `${prefix} client_key`,
              'failed',
              redact(result.error || 'Could not reach the Pterodactyl panel for the Client API check.', [clientKey]),
              null,
              result.durationMs
            )
          );
        } else if (result.ok) {
          checks.push(
            check(
              `${prefix} client_key`,
              'ok',
              `Client API key is valid (HTTP ${result.status}).`,
              result.status,
              result.durationMs
            )
          );
        } else {
          const status = result.status ?? 0;
          const detail = responseDetail(result, `HTTP ${status}`);
          checks.push(
            check(
              `${prefix} client_key`,
              'warning',
              redact(
                `Client API key check failed (HTTP ${status}: ${detail}). Provisioning can still work with the Application key, but console, power and metrics stay disabled until this key is fixed.`,
                [clientKey]
              ),
              status,
              result.durationMs
            )
          );
        }
      }
    }
  }

  return targetResult('pterodactyl', {
    enabled: allEnabled,
    configured,
    checks,
  });
}

export async function runDiagnostics(options: { targets?: DiagnosticTarget[] } = {}): Promise<DiagnosticsReport> {
  const requested = new Set(options.targets && options.targets.length > 0 ? options.targets : DIAGNOSTIC_TARGETS);
  const runners: Record<DiagnosticTarget, () => Promise<DiagnosticTargetResult>> = {
    famgateway: checkFamGateway,
    nowpayments: checkNowPayments,
    pterodactyl: checkPterodactyl,
    email: checkEmail,
  };
  const selected = DIAGNOSTIC_TARGETS.filter((target) => requested.has(target));
  const results = await Promise.all(selected.map((target) => runners[target]()));
  return {
    ranAt: new Date().toISOString(),
    readOnly: true,
    note: READ_ONLY_NOTE,
    results,
  };
}
