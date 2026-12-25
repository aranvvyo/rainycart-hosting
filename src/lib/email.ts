import 'server-only';

/**
 * Sends transactional email through Resend when RESEND_API_KEY is set.
 * Without a key, messages are not delivered. In non-production the caller may
 * return a verification/reset link directly to the developer.
 */
export async function sendEmail(input: { to: string; subject: string; html: string; text?: string }): Promise<{
  delivered: boolean;
  provider: 'resend' | 'none';
  error?: string;
}> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.info(`[email] RESEND_API_KEY is not set. Skipped "${input.subject}" to ${input.to}.`);
    return { delivered: false, provider: 'none' };
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'RainyCart Hosting <noreply@rainycart.host>',
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });
    if (!response.ok) {
      const body = await response.text();
      console.error('[email] Resend rejected the message:', response.status, body.slice(0, 300));
      return { delivered: false, provider: 'resend', error: `Email provider returned HTTP ${response.status}` };
    }
    return { delivered: true, provider: 'resend' };
  } catch (error) {
    console.error('[email] delivery failed', error);
    return { delivered: false, provider: 'resend', error: 'Email delivery failed.' };
  }
}

export function canRevealDevToken(): boolean {
  return !process.env.RESEND_API_KEY && process.env.NODE_ENV !== 'production';
}

export function emailLayout(title: string, body: string, cta?: { label: string; url: string }): string {
  return `<!doctype html><html><body style="margin:0;background:#080B0D;color:#F5F7F4;font-family:Arial,sans-serif;padding:32px">
  <div style="max-width:560px;margin:0 auto;background:#151C18;border:1px solid #243029;border-radius:18px;padding:32px">
    <div style="font-weight:700;color:#A6FF4D;letter-spacing:-0.02em;font-size:20px;margin-bottom:24px">RainyCart Hosting</div>
    <h1 style="font-size:24px;margin:0 0 12px;color:#F5F7F4">${title}</h1>
    <div style="color:#C8D0C9;font-size:15px;line-height:1.6">${body}</div>
    ${cta ? `<a href="${cta.url}" style="display:inline-block;margin-top:24px;background:#64E83D;color:#08110A;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${cta.label}</a>` : ''}
    <p style="color:#7E8880;font-size:12px;margin-top:28px">If you did not request this message, you can ignore it.</p>
  </div></body></html>`;
}
