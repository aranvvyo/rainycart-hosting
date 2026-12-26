import 'server-only';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

interface LayoutOptions {
  title: string;
  intro: string;
  rows?: { label: string; value: string }[];
  cta?: { label: string; url: string };
  note?: string;
}

function content(title: string, body: string, cta?: { label: string; url: string }, note = 'If you did not request this message, you can ignore it.'): string {
  return `<!doctype html><html><body style="margin:0;background:#080B0D;color:#F5F7F4;font-family:Arial,sans-serif;padding:32px">
  <div style="max-width:560px;margin:0 auto;background:#151C18;border:1px solid #243029;border-radius:18px;padding:32px">
    <div style="font-weight:700;color:#A6FF4D;letter-spacing:-0.02em;font-size:20px;margin-bottom:24px">Swappy Hosting</div>
    <h1 style="font-size:24px;margin:0 0 12px;color:#F5F7F4">${escapeHtml(title)}</h1>
    <div style="color:#C8D0C9;font-size:15px;line-height:1.6">${body}</div>
    ${cta ? `<a href="${escapeHtml(cta.url)}" style="display:inline-block;margin-top:24px;background:#64E83D;color:#08110A;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${escapeHtml(cta.label)}</a>` : ''}
    <p style="color:#7E8880;font-size:12px;margin-top:28px">${escapeHtml(note)}</p>
    <p style="color:#7E8880;font-size:12px;margin-top:8px">Swappy Hosting · VPS, RDP and game server hosting</p>
  </div></body></html>`;
}

function text(title: string, lines: string[], cta?: { label: string; url: string }): string {
  return [`Swappy Hosting`, ``, title, ``, ...lines, ...(cta ? [``, `${cta.label}: ${cta.url}`] : []), ``, `If you did not request this message, you can ignore it.`].join('\n');
}

function build(options: LayoutOptions): EmailContent {
  const rows = options.rows ?? [];
  const rowsHtml = rows.length
    ? `<table role="presentation" style="width:100%;margin:18px 0;border-collapse:collapse;font-size:14px">${rows
        .map(
          (row) =>
            `<tr><td style="padding:8px 0;color:#7E8880;border-bottom:1px solid #243029">${escapeHtml(row.label)}</td><td style="padding:8px 0;color:#F5F7F4;text-align:right;font-weight:700;border-bottom:1px solid #243029">${escapeHtml(row.value)}</td></tr>`
        )
        .join('')}</table>`
    : '';
  const body = `<p style="margin:0 0 12px">${escapeHtml(options.intro)}</p>${rowsHtml}${options.note ? `<p style="margin:12px 0 0;color:#7E8880;font-size:13px">${escapeHtml(options.note)}</p>` : ''}`;
  return {
    subject: options.title,
    html: content(options.title, body, options.cta, options.note),
    text: text(options.title, [options.intro, ...rows.map((row) => `${row.label}: ${row.value}`), ...(options.note ? [options.note] : [])], options.cta),
  };
}

export function otpEmail(input: { code: string; purpose: 'REGISTER' | 'LOGIN' | 'EMAIL_VERIFY'; expiresInSeconds: number }): EmailContent {
  const purposeLabel = input.purpose === 'REGISTER' ? 'Confirm your Swappy account' : input.purpose === 'LOGIN' ? 'Your Swappy sign-in code' : 'Verify your Swappy email';
  const minutes = Math.max(1, Math.round(input.expiresInSeconds / 60));
  const subject = purposeLabel;
  const body = `<p style="margin:0 0 12px">${input.purpose === 'REGISTER' ? 'Welcome to Swappy Hosting. Enter this code to finish creating your account.' : input.purpose === 'LOGIN' ? 'Enter this code to finish signing in to your Swappy account.' : 'Enter this code to verify your email address.'}</p>
  <div style="margin:22px 0;padding:18px;border-radius:14px;background:#0B100D;border:1px solid #243029;text-align:center;font-family:monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#A6FF4D">${escapeHtml(input.code)}</div>
  <p style="margin:0;color:#C8D0C9;font-size:14px">This code expires in ${minutes} minute${minutes === 1 ? '' : 's'} and can be used once. Swappy staff will never ask for this code.</p>`;
  return {
    subject,
    html: content(subject, body, undefined, 'If you did not request this code, ignore this email and consider changing your password.'),
    text: text(subject, [`Your one-time code is: ${input.code}`, `It expires in ${minutes} minute${minutes === 1 ? '' : 's'} and can be used once.`, 'Swappy staff will never ask for this code.'], undefined),
  };
}

export function welcomeEmail(name: string): EmailContent {
  return build({
    title: 'Welcome to Swappy Hosting',
    intro: `Hi ${name}, your account is active and your email is verified. You can now order VPS, RDP or game servers and manage them from your dashboard.`,
    cta: { label: 'Open dashboard', url: `${appUrl()}/dashboard` },
    note: 'Your email is verified. Keep your password and one-time codes private.',
  });
}

export function passwordResetEmail(url: string): EmailContent {
  return {
    subject: 'Reset your Swappy Hosting password',
    html: content(
      'Reset your password',
      '<p style="margin:0 0 12px">Use the button below to choose a new password. This link expires in 60 minutes and works once.</p><p style="margin:0;color:#7E8880;font-size:13px">If you did not request this, ignore this email. Your password will not change.</p>',
      { label: 'Reset password', url }
    ),
    text: text('Reset your password', ['Use this one-time link within 60 minutes:', url], { label: 'Reset password', url }),
  };
}

export function passwordChangedEmail(input: { ip?: string | null }): EmailContent {
  return build({
    title: 'Your Swappy password was changed',
    intro: 'Your account password was changed and all other sessions were signed out.',
    rows: input.ip ? [{ label: 'Request IP', value: input.ip }] : undefined,
    cta: { label: 'Secure my account', url: `${appUrl()}/forgot-password` },
    note: 'If you did not make this change, reset your password immediately and contact support.',
  });
}

export function newLoginEmail(input: { ip?: string | null; time?: Date }): EmailContent {
  return build({
    title: 'New sign-in to your Swappy account',
    intro: 'A new session was started on your account.',
    rows: [
      { label: 'Time', value: (input.time ?? new Date()).toUTCString() },
      ...(input.ip ? [{ label: 'IP address', value: input.ip }] : []),
    ],
    note: 'If this was not you, change your password and sign out all sessions from Security.',
  });
}

export function orderConfirmationEmail(input: { name: string; orderNumber: string; total: string; product: string }): EmailContent {
  return build({
    title: `Order ${input.orderNumber} created`,
    intro: `Hi ${input.name}, we received your order. It will be processed after payment is verified.`,
    rows: [
      { label: 'Order', value: input.orderNumber },
      { label: 'Product', value: input.product },
      { label: 'Total', value: input.total },
    ],
    cta: { label: 'View orders', url: `${appUrl()}/dashboard/services` },
  });
}

export function paymentConfirmationEmail(input: { name: string; orderNumber: string; amount: string; method: string }): EmailContent {
  return build({
    title: `Payment confirmed for ${input.orderNumber}`,
    intro: `Hi ${input.name}, your payment was verified and your order is now being processed.`,
    rows: [
      { label: 'Order', value: input.orderNumber },
      { label: 'Amount', value: input.amount },
      { label: 'Method', value: input.method },
    ],
    cta: { label: 'Open services', url: `${appUrl()}/dashboard/services` },
  });
}

export function walletEmail(input: { name: string; direction: 'credit' | 'debit'; amount: string; description: string; balance: string }): EmailContent {
  return build({
    title: `Wallet ${input.direction === 'credit' ? 'credited' : 'debited'}`,
    intro: `Hi ${input.name}, your Swappy wallet was ${input.direction === 'credit' ? 'credited' : 'debited'}.`,
    rows: [
      { label: 'Amount', value: input.amount },
      { label: 'Reason', value: input.description },
      { label: 'New balance', value: input.balance },
    ],
    cta: { label: 'View wallet', url: `${appUrl()}/dashboard/wallet` },
  });
}

export function serviceActivatedEmail(input: { name: string; serviceName: string; link?: string }): EmailContent {
  return build({
    title: `${input.serviceName} is active`,
    intro: `Hi ${input.name}, your service is ready. You can manage power, console and credentials from your dashboard.`,
    cta: { label: 'Manage service', url: `${appUrl()}${input.link ?? '/dashboard/services'}` },
  });
}

export function serverCredentialsEmail(input: { name: string; serviceName: string; link?: string }): EmailContent {
  return build({
    title: `Server details ready: ${input.serviceName}`,
    intro: `Hi ${input.name}, the connection details for your server are ready. For security, credentials are never included in email. Sign in and open your service to reveal them.`,
    cta: { label: 'Open service', url: `${appUrl()}/${input.link ?? 'dashboard/services'}` },
    note: 'Never share your server password. Swappy staff will never ask for it by email.',
  });
}

export function renewalReminderEmail(input: { name: string; serviceName: string; dueDate: string; amount: string }): EmailContent {
  return build({
    title: `Renewal reminder: ${input.serviceName}`,
    intro: `Hi ${input.name}, your service renews soon. Add funds to your wallet to keep automatic renewal working.`,
    rows: [
      { label: 'Service', value: input.serviceName },
      { label: 'Due date', value: input.dueDate },
      { label: 'Renewal amount', value: input.amount },
    ],
    cta: { label: 'Manage renewals', url: `${appUrl()}/dashboard/renewals` },
  });
}

export function expiryEmail(input: { name: string; serviceName: string; dueDate: string }): EmailContent {
  return build({
    title: `${input.serviceName} has expired`,
    intro: `Hi ${input.name}, your service passed its renewal and grace period and was suspended. Renew it to restore service.`,
    rows: [
      { label: 'Service', value: input.serviceName },
      { label: 'Due date', value: input.dueDate },
    ],
    cta: { label: 'Renew now', url: `${appUrl()}/dashboard/renewals` },
  });
}

export function refundEmail(input: { name: string; orderNumber: string; amount: string }): EmailContent {
  return build({
    title: `Refund processed for ${input.orderNumber}`,
    intro: `Hi ${input.name}, your order was refunded to your Swappy wallet.`,
    rows: [
      { label: 'Order', value: input.orderNumber },
      { label: 'Refund amount', value: input.amount },
    ],
    cta: { label: 'View wallet', url: `${appUrl()}/dashboard/wallet` },
  });
}

export function serviceExpiringEmail(input: { name: string; serviceName: string; dueDate: string }): EmailContent {
  return expiryEmail({ name: input.name, serviceName: input.serviceName, dueDate: input.dueDate });
}

function appUrl(): string {
  return (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}
