import 'server-only';
import { escapeHtml } from './email-templates';
import { CircuitOpenError, withCircuitBreaker } from './resilience';
import { log } from './logger';

export type EmailProviderName = 'resend' | 'console' | 'none';

export type EmailFailureCode =
  | 'not_configured'
  | 'invalid_sender'
  | 'invalid_api_key'
  | 'rate_limited'
  | 'provider_rejected'
  | 'provider_unavailable'
  | 'invalid_response'
  | 'network_error'
  | 'timeout'
  | 'circuit_open';

export interface EmailConfig {
  provider: EmailProviderName;
  apiKey: string | null;
  from: string;
  fromAddress: string;
  fromDomain: string;
  sandboxSender: boolean;
  configured: boolean;
  reason: string | null;
}

export interface SendEmailResult {
  delivered: boolean;
  provider: EmailProviderName;
  id?: string;
  error?: string;
  failureType?: EmailFailureCode;
  httpStatus?: number;
  providerMessage?: string;
}

interface EmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
  idempotencyKey?: string;
}

export interface CapturedEmail {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

type EmailCaptureHook = (email: CapturedEmail) => void;

// Test-only hook. It is never set by application code and is not reachable over HTTP.
// Production refuses to install it, so runtime behavior there is unchanged.
let emailCaptureForTests: EmailCaptureHook | null = null;

export function __setEmailCaptureForTests(capture: EmailCaptureHook | null): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Email capture is not available in production.');
  }
  emailCaptureForTests = capture;
}

/** Internal server-only configuration. Never return apiKey to clients or logs. */
export function getEmailConfig(): EmailConfig {
  const selected = (process.env.EMAIL_PROVIDER || 'resend').trim().toLowerCase();
  const apiKey = (process.env.EMAIL_API_KEY || process.env.RESEND_API_KEY || '').trim();
  const rawFrom = (process.env.EMAIL_FROM || '').trim();
  const isProduction = process.env.NODE_ENV === 'production';
  // Console mode writes full email bodies (including OTP codes) to logs, so it is never allowed in production.
  const consoleMode = selected === 'console' && !isProduction;
  // In production EMAIL_FROM must be set explicitly to a verified sender. The Resend sandbox
  // address is for local testing only and only delivers to the Resend account owner.
  const from = rawFrom || (isProduction ? (consoleMode ? 'Swappy Hosting <console@localhost>' : '') : 'Swappy Hosting <onboarding@resend.dev>');
  const match = from.match(/<([^>]+)>/);
  const fromAddress = (match ? match[1] : from).trim().toLowerCase();
  const fromDomain = fromAddress.includes('@') ? fromAddress.split('@')[1] ?? '' : '';
  const senderValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress);
  const sandboxSender = fromDomain === 'resend.dev';

  let reason: string | null = null;
  if (selected === 'console' && isProduction) reason = 'EMAIL_PROVIDER=console is not allowed in production.';
  else if (consoleMode) reason = null;
  else if (selected !== 'resend') reason = `EMAIL_PROVIDER is "${selected || 'unset'}", so transactional email is disabled.`;
  else if (!apiKey) reason = 'EMAIL_API_KEY is not configured.';
  else if (!from) reason = 'EMAIL_FROM is not configured. Set it to a sender on a verified Resend domain.';
  else if (!senderValid) reason = 'EMAIL_FROM does not contain a valid sender address.';

  const provider: EmailProviderName = reason ? 'none' : consoleMode ? 'console' : 'resend';
  return { provider, apiKey: apiKey || null, from, fromAddress, fromDomain, sandboxSender, configured: provider !== 'none', reason };
}

export function emailConfigured(): boolean {
  return getEmailConfig().configured;
}

export function emailProviderName(): EmailProviderName {
  return getEmailConfig().provider;
}

/** Non-secret sender details for diagnostics and health pages. */
export function emailSenderSummary(): { provider: EmailProviderName; configured: boolean; senderDomain: string | null; sandboxSender: boolean; reason: string | null } {
  const config = getEmailConfig();
  return {
    provider: config.provider,
    configured: config.configured,
    senderDomain: config.fromDomain || null,
    sandboxSender: config.sandboxSender,
    reason: config.reason,
  };
}

/** Resend API base. Overrides are accepted only outside production so tests can use a local mock. */
export function getEmailApiBaseUrl(): string {
  const fallback = 'https://api.resend.com';
  const raw = process.env.EMAIL_API_BASE_URL?.trim();
  if (!raw || process.env.NODE_ENV === 'production') return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return raw.replace(/\/+$/, '');
  } catch {
    /* ignore invalid override */
  }
  return fallback;
}

function envInt(name: string, fallback: number, min: number, max: number): number {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanProviderMessage(value: string, apiKey: string | null): string {
  let result = value.replace(/\s+/g, ' ').trim();
  if (apiKey) result = result.split(apiKey).join('[redacted]');
  result = result.replace(/re_[A-Za-z0-9_:-]{8,}/g, '[redacted]');
  return result.slice(0, 300);
}

function parseProviderError(raw: string, apiKey: string | null): { message: string; name: string | null } {
  let message = raw;
  let name: string | null = null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const rawMessage = parsed.message ?? parsed.error ?? parsed.detail;
    if (typeof rawMessage === 'string' && rawMessage.trim()) message = rawMessage;
    if (typeof parsed.name === 'string') name = parsed.name;
  } catch {
    /* non-JSON body */
  }
  return { message: cleanProviderMessage(message || raw, apiKey), name };
}

function classifyFailure(status: number, message: string): { failureType: EmailFailureCode; error: string; retryable: boolean } {
  const lower = message.toLowerCase();
  if (status === 401 || status === 403) {
    if (/testing email|own email|verify|domain|from/i.test(lower)) {
      return {
        failureType: 'invalid_sender',
        error: 'Resend rejected the sender or recipient. In sandbox mode Resend only delivers to the account owner; verify your sending domain and EMAIL_FROM.',
        retryable: false,
      };
    }
    return { failureType: 'invalid_api_key', error: 'Resend rejected EMAIL_API_KEY. Check the API key in Vercel.', retryable: false };
  }
  if (status === 429) {
    return { failureType: 'rate_limited', error: 'Resend rate limit reached. Try again shortly.', retryable: true };
  }
  if (status === 422 || status === 400) {
    if (/from|sender|domain|verify|testing email|own email|recipient/i.test(lower)) {
      return {
        failureType: 'invalid_sender',
        error: 'Resend rejected the sender address or recipient. Use a verified sending domain and a valid EMAIL_FROM.',
        retryable: false,
      };
    }
    return { failureType: 'provider_rejected', error: 'Resend rejected the email request.', retryable: false };
  }
  if (status >= 500) {
    return { failureType: 'provider_unavailable', error: 'Resend is temporarily unavailable.', retryable: true };
  }
  return { failureType: 'provider_rejected', error: `Resend rejected the email request (HTTP ${status}).`, retryable: false };
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(2000, Math.round(seconds * 1000));
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.min(2000, Math.max(0, date - Date.now()));
  return null;
}

class EmailAttemptFailure extends Error {
  result: SendEmailResult;
  constructor(result: SendEmailResult) {
    super(result.error ?? 'Email delivery failed.');
    this.name = 'EmailAttemptFailure';
    this.result = result;
  }
}

async function sendOnce(config: EmailConfig, input: EmailInput): Promise<{ result: SendEmailResult; retryAfterMs: number | null }> {
  const timeoutMs = envInt('EMAIL_TIMEOUT_MS', 10_000, 1_000, 30_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (input.idempotencyKey && input.idempotencyKey.length <= 256) headers['Idempotency-Key'] = input.idempotencyKey;
    const response = await fetch(`${getEmailApiBaseUrl()}/emails`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: config.from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: controller.signal,
      cache: 'no-store',
    });
    const raw = await response.text().catch(() => '');
    if (response.ok) {
      let id: string | null = null;
      try {
        const parsed = JSON.parse(raw) as { id?: unknown };
        if (typeof parsed.id === 'string' && parsed.id.trim()) id = parsed.id.trim();
      } catch {
        /* handled below */
      }
      if (!id) {
        return {
          result: {
            delivered: false,
            provider: 'resend',
            failureType: 'invalid_response',
            httpStatus: response.status,
            error: 'Resend returned success without a message ID, so delivery was not confirmed.',
          },
          retryAfterMs: null,
        };
      }
      return { result: { delivered: true, provider: 'resend', id, httpStatus: response.status }, retryAfterMs: null };
    }
    const parsed = parseProviderError(raw, config.apiKey);
    const failure = classifyFailure(response.status, parsed.message);
    return {
      result: {
        delivered: false,
        provider: 'resend',
        failureType: failure.failureType,
        httpStatus: response.status,
        error: failure.error,
        providerMessage: parsed.message || undefined,
      },
      retryAfterMs: parseRetryAfterMs(response.headers.get('retry-after')),
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    return {
      result: {
        delivered: false,
        provider: 'resend',
        failureType: isTimeout ? 'timeout' : 'network_error',
        error: isTimeout ? 'Resend request timed out.' : 'Could not reach Resend.',
      },
      retryAfterMs: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends transactional email through Resend. Delivery is reported only after Resend
 * returns a message ID. Temporary failures (429, 5xx, network, timeout) are retried with
 * backoff; permanent configuration errors are reported immediately without retry.
 * Logs contain only status, classification and a redacted provider message.
 */
export async function sendEmail(input: EmailInput): Promise<SendEmailResult> {
  const config = getEmailConfig();
  if (emailCaptureForTests) {
    emailCaptureForTests({ to: input.to, subject: input.subject, html: input.html, text: input.text });
  }
  if (config.provider === 'console') {
    // Explicit opt-in (EMAIL_PROVIDER=console): write the message to server logs only.
    // No email leaves the server. OTP codes in the message appear in these logs.
    const body = (input.text ?? input.html.replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').trim();
    console.log(`[email:console] to=${input.to} subject=${JSON.stringify(input.subject)}\n${body}`);
    return { delivered: true, provider: 'console' };
  }
  if (!config.configured || !config.apiKey) {
    log('warn', 'email.not_configured', { reason: config.reason ?? 'not_configured' });
    return { delivered: false, provider: 'none', failureType: 'not_configured', error: config.reason ?? 'Email is not configured.' };
  }
  const maxAttempts = envInt('EMAIL_MAX_ATTEMPTS', 3, 1, 5);
  const baseDelayMs = envInt('EMAIL_RETRY_BASE_MS', 350, 1, 5_000);
  const toDomain = input.to.includes('@') ? input.to.split('@')[1] : 'unknown';
  const failSafe = (result: SendEmailResult) => {
    log('error', 'email.delivery_failed', {
      reason: result.failureType,
      httpStatus: result.httpStatus,
      providerMessage: result.providerMessage,
      toDomain,
    });
    return result;
  };

  try {
    return await withCircuitBreaker(
      'email:resend',
      async () => {
        let last: SendEmailResult | null = null;
        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          const { result, retryAfterMs } = await sendOnce(config, input);
          if (result.delivered) {
            log('info', 'email.accepted', { provider: result.provider, messageId: result.id, toDomain });
            return result;
          }
          last = result;
          const retryable =
            result.failureType === 'rate_limited' ||
            result.failureType === 'provider_unavailable' ||
            result.failureType === 'network_error' ||
            result.failureType === 'timeout';
          if (!retryable || attempt === maxAttempts) {
            if (retryable) throw new EmailAttemptFailure(result);
            return failSafe(result);
          }
          const backoff = Math.min(2_000, baseDelayMs * 2 ** (attempt - 1));
          const delay = Math.max(1, retryAfterMs ?? backoff);
          log('warn', 'email.retry_scheduled', {
            attempt,
            nextAttempt: attempt + 1,
            reason: result.failureType,
            httpStatus: result.httpStatus,
            delayMs: delay,
            toDomain,
          });
          await sleep(delay);
        }
        return failSafe(last ?? { delivered: false, provider: 'resend', failureType: 'provider_rejected', error: 'Email delivery failed.' });
      },
      { failureThreshold: 5, cooldownMs: 30_000 }
    );
  } catch (error) {
    if (error instanceof EmailAttemptFailure) return failSafe(error.result);
    if (error instanceof CircuitOpenError) {
      log('error', 'email.delivery_failed', { reason: 'circuit_open', toDomain });
      return { delivered: false, provider: 'resend', failureType: 'circuit_open', error: error.message };
    }
    log('error', 'email.delivery_failed', { reason: 'unexpected', toDomain, error: error instanceof Error ? error.message : 'Unknown error' });
    return { delivered: false, provider: 'resend', failureType: 'network_error', error: 'Email delivery failed.' };
  }
}

/** Sends a small branded test email. Used only by the protected admin diagnostic action. */
export async function sendTestEmail(to: string, senderName = 'Swappy Hosting'): Promise<SendEmailResult> {
  const { testEmail } = await import('./email-templates');
  const mail = testEmail({ senderName });
  return sendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: `test-email:${Date.now()}` });
}

export function emailLayout(title: string, body: string, cta?: { label: string; url: string }): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#080B0D;color:#F5F7F4;font-family:Arial,sans-serif;padding:32px">
  <div style="max-width:560px;margin:0 auto;background:#151C18;border:1px solid #243029;border-radius:18px;padding:32px">
    <div style="font-weight:700;color:#A6FF4D;letter-spacing:-0.02em;font-size:20px;margin-bottom:24px">Swappy Hosting</div>
    <h1 style="font-size:24px;margin:0 0 12px;color:#F5F7F4">${escapeHtml(title)}</h1>
    <div style="color:#C8D0C9;font-size:15px;line-height:1.6">${body}</div>
    ${cta ? `<a href="${escapeHtml(cta.url)}" style="display:inline-block;margin-top:24px;background:#64E83D;color:#08110A;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${escapeHtml(cta.label)}</a>` : ''}
    <p style="color:#7E8880;font-size:12px;margin-top:28px">If you did not request this message, you can ignore it.</p>
  </div></body></html>`;
}
