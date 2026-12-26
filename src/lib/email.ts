import 'server-only';
import { escapeHtml } from './email-templates';
import { CircuitOpenError, withCircuitBreaker } from './resilience';
import { log } from './logger';
import { DEFAULT_EMAIL_FROM, emailApiKey, emailApiKeySource, emailFrom, emailNotConfiguredReason } from './email-config';

export { DEFAULT_EMAIL_FROM, emailApiKey, emailApiKeySource, emailFrom, emailNotConfiguredReason };

export type EmailProviderName = 'resend' | 'none';

function providerConfig(): { provider: EmailProviderName; apiKey: string | null; from: string } {
  const selected = (process.env.EMAIL_PROVIDER || 'resend').trim().toLowerCase();
  const apiKey = emailApiKey();
  const provider: EmailProviderName = selected === 'resend' && apiKey ? 'resend' : 'none';
  return { provider, apiKey, from: emailFrom() };
}


export function emailConfigured(): boolean {
  return providerConfig().provider !== 'none';
}

export function emailProviderName(): EmailProviderName {
  return providerConfig().provider;
}

/**
 * Sends transactional email through Resend when EMAIL_API_KEY (or legacy RESEND_API_KEY) is set.
 * The call has a timeout and a circuit breaker so a slow provider never blocks the whole request.
 * In development, when the provider is not configured, callers may return a dev code/link.
 */
export async function sendEmail(input: { to: string; subject: string; html: string; text?: string }): Promise<{
  delivered: boolean;
  provider: EmailProviderName;
  error?: string;
}> {
  const config = providerConfig();
  if (config.provider === 'none' || !config.apiKey) {
    const reason = emailNotConfiguredReason() ?? 'provider unavailable';
    log('warn', 'email.not_configured', { subject: input.subject, reason });
    return { delivered: false, provider: 'none', error: `Email is not configured: ${reason}.` };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    return await withCircuitBreaker(
      'email:resend',
      async () => {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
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
        if (!response.ok) {
          // Log Resend's error name and message only. The raw body and the API key are never logged.
          const detail = await readProviderError(response, config.apiKey);
          log('error', 'email.provider_rejected', {
            status: response.status,
            providerError: detail.name,
            providerMessage: detail.message,
            subject: input.subject,
          });
          return { delivered: false, provider: 'resend', error: `Email provider returned HTTP ${response.status}` };
        }
        return { delivered: true, provider: 'resend' };
      },
      { failureThreshold: 5, cooldownMs: 60_000 }
    );
  } catch (error) {
    const message = error instanceof CircuitOpenError ? error.message : error instanceof Error && error.name === 'AbortError' ? 'Email provider timed out.' : 'Email delivery failed.';
    log('error', 'email.delivery_failed', { subject: input.subject, reason: message });
    return { delivered: false, provider: 'resend', error: message };
  } finally {
    clearTimeout(timer);
  }
}

/** Extracts Resend's short error name and message from a failed response. Never returns the raw body. */
async function readProviderError(response: Response, apiKey: string | null): Promise<{ name?: string; message?: string }> {
  try {
    const parsed = (await response.json()) as { name?: unknown; message?: unknown };
    const scrub = (value: string) => (apiKey ? value.split(apiKey).join('[redacted]') : value).slice(0, 200);
    return {
      name: typeof parsed.name === 'string' ? scrub(parsed.name).slice(0, 80) : undefined,
      message: typeof parsed.message === 'string' ? scrub(parsed.message) : undefined,
    };
  } catch {
    return {};
  }
}

export function canRevealDevToken(): boolean {
  return !emailConfigured() && process.env.NODE_ENV !== 'production';
}

export function emailLayout(title: string, body: string, cta?: { label: string; url: string }): string {
  return `<!doctype html><html><body style="margin:0;background:#080B0D;color:#F5F7F4;font-family:Arial,sans-serif;padding:32px">
  <div style="max-width:560px;margin:0 auto;background:#151C18;border:1px solid #243029;border-radius:18px;padding:32px">
    <div style="font-weight:700;color:#A6FF4D;letter-spacing:-0.02em;font-size:20px;margin-bottom:24px">Swappy Hosting</div>
    <h1 style="font-size:24px;margin:0 0 12px;color:#F5F7F4">${escapeHtml(title)}</h1>
    <div style="color:#C8D0C9;font-size:15px;line-height:1.6">${body}</div>
    ${cta ? `<a href="${escapeHtml(cta.url)}" style="display:inline-block;margin-top:24px;background:#64E83D;color:#08110A;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${escapeHtml(cta.label)}</a>` : ''}
    <p style="color:#7E8880;font-size:12px;margin-top:28px">If you did not request this message, you can ignore it.</p>
  </div></body></html>`;
}
