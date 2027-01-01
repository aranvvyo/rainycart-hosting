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
  subject?: string;
  preheader?: string;
  intro: string;
  rows?: { label: string; value: string }[];
  cta?: { label: string; url: string };
  note?: string;
  code?: string;
  codeLabel?: string;
}

function appUrl(): string {
  return (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

function supportEmail(): string {
  return process.env.SUPPORT_EMAIL || 'support@rainycart.host';
}

/**
 * Responsive Swappy email shell. Uses light styles by default and dark overrides where the
 * email client supports prefers-color-scheme, so text stays readable in both modes.
 */
function content(input: { title: string; preheader: string; body: string; cta?: { label: string; url: string }; note?: string }): string {
  const { title, preheader, body, cta, note } = input;
  const safeUrl = appUrl();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
  body { margin:0; padding:0; background:#F2F6F0; }
  .email-bg { background:#F2F6F0; }
  .card { background:#FFFFFF; border:1px solid #DDE7DB; }
  .heading { color:#0E1711; }
  .text { color:#33413A; }
  .muted { color:#66746B; }
  .row-label { color:#66746B; }
  .row-value { color:#0E1711; }
  .row-cell { border-bottom:1px solid #E7EEE5; }
  .code-box { background:#F4FAEF; border:1px solid #CBE8BF; color:#1B5E20; }
  .divider { border-top:1px solid #E7EEE5; }
  .btn { color:#08110A !important; }
  @media (max-width: 600px) {
    .wrap { padding:12px !important; }
    .card { padding:24px 20px !important; border-radius:14px !important; }
    .heading { font-size:23px !important; }
    .btn-wrap { width:100% !important; }
    .btn { display:block !important; text-align:center !important; padding:14px 18px !important; }
    .code-box { font-size:30px !important; letter-spacing:6px !important; }
  }
  @media (prefers-color-scheme: dark) {
    body, .email-bg { background:#080B0D !important; }
    .card { background:#141B17 !important; border-color:#28332C !important; }
    .heading { color:#F5F7F4 !important; }
    .text { color:#D5DDD6 !important; }
    .muted, .row-label { color:#93A097 !important; }
    .row-value { color:#F5F7F4 !important; }
    .row-cell { border-bottom-color:#28332C !important; }
    .code-box { background:#0B100D !important; border-color:#2A3730 !important; color:#A6FF4D !important; }
    .divider { border-top-color:#28332C !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#F2F6F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-bg" style="background:#F2F6F0;">
  <tr><td align="center" class="wrap" style="padding:28px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;">
      <tr><td style="padding:0 0 18px 4px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="background:#0B100D;border-radius:12px;padding:10px 14px;">
            <span style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#F5F7F4;">Swappy<span style="color:#A6FF4D;"> Hosting</span></span>
          </td>
        </tr></table>
      </td></tr>
      <tr><td class="card" style="background:#FFFFFF;border:1px solid #DDE7DB;border-radius:18px;padding:34px 34px 30px;">
        <h1 class="heading" style="margin:0 0 14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:26px;line-height:1.25;font-weight:800;letter-spacing:-0.03em;color:#0E1711;">${escapeHtml(title)}</h1>
        <div class="text" style="font-size:15px;line-height:1.65;color:#33413A;">${body}</div>
        ${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn-wrap" style="margin-top:26px;"><tr><td style="border-radius:10px;background:#64E83D;"><a class="btn" href="${escapeHtml(cta.url)}" style="display:inline-block;padding:13px 22px;border-radius:10px;background:#64E83D;color:#08110A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:800;text-decoration:none;">${escapeHtml(cta.label)}</a></td></tr></table>` : ''}
        ${note ? `<p class="muted" style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#66746B;">${escapeHtml(note)}</p>` : ''}
      </td></tr>
      <tr><td class="divider" style="padding:20px 8px 0;border-top:1px solid #DDE7DB;margin-top:20px;">
        <p class="muted" style="margin:0 0 6px;font-size:12px;line-height:1.6;color:#66746B;">Swappy Hosting · VPS, RDP and game server hosting</p>
        <p class="muted" style="margin:0;font-size:12px;line-height:1.6;color:#66746B;">Need help? <a href="mailto:${escapeHtml(supportEmail())}" style="color:#4A8F2A;text-decoration:underline;">${escapeHtml(supportEmail())}</a> · <a href="${escapeHtml(safeUrl)}" style="color:#4A8F2A;text-decoration:underline;">${escapeHtml(safeUrl.replace(/^https?:\/\//, ''))}</a></p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function text(title: string, lines: string[], cta?: { label: string; url: string }, note = 'If you did not request this message, you can ignore it.'): string {
  return [
    'Swappy Hosting',
    '',
    title,
    '',
    ...lines,
    ...(cta ? ['', `${cta.label}: ${cta.url}`] : []),
    '',
    note,
    `Support: ${supportEmail()}`,
  ].join('\n');
}

function build(options: LayoutOptions): EmailContent {
  const rows = options.rows ?? [];
  const rowsHtml = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:18px 0;border-collapse:collapse;font-size:14px;">${rows
        .map(
          (row) =>
            `<tr><td class="row-label row-cell" style="padding:10px 0;color:#66746B;border-bottom:1px solid #E7EEE5;vertical-align:top;">${escapeHtml(row.label)}</td><td class="row-value row-cell" align="right" style="padding:10px 0;color:#0E1711;text-align:right;font-weight:700;border-bottom:1px solid #E7EEE5;vertical-align:top;">${escapeHtml(row.value)}</td></tr>`
        )
        .join('')}</table>`
    : '';
  const codeHtml = options.code
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;"><tr><td align="center" class="code-box" style="background:#F4FAEF;border:1px solid #CBE8BF;border-radius:14px;padding:18px 12px;">${options.codeLabel ? `<div class="muted" style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#66746B;margin-bottom:8px;">${escapeHtml(options.codeLabel)}</div>` : ''}<span style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#1B5E20;">${escapeHtml(options.code)}</span></td></tr></table>`
    : '';
  const body = `<p style="margin:0 0 12px;">${escapeHtml(options.intro)}</p>${rowsHtml}${codeHtml}`;
  const title = options.title;
  const subject = options.subject ?? options.title;
  return {
    subject,
    html: content({
      title,
      preheader: options.preheader ?? options.intro,
      body,
      cta: options.cta,
      note: options.note,
    }),
    text: text(
      title,
      [options.intro, ...rows.map((row) => `${row.label}: ${row.value}`), ...(options.code ? [`${options.codeLabel ?? 'Code'}: ${options.code}`] : []), ...(options.note ? [options.note] : [])],
      options.cta,
      options.note ?? 'If you did not request this message, you can ignore it.'
    ),
  };
}

export function otpEmail(input: { code: string; purpose: 'REGISTER' | 'LOGIN' | 'EMAIL_VERIFY' | 'EMAIL_CHANGE'; expiresInSeconds: number }): EmailContent {
  const purposeLabel =
    input.purpose === 'REGISTER'
      ? 'Confirm your Swappy account'
      : input.purpose === 'LOGIN'
        ? 'Your Swappy sign-in code'
        : input.purpose === 'EMAIL_CHANGE'
          ? 'Confirm your new Swappy email'
          : 'Verify your Swappy email';
  const intro =
    input.purpose === 'REGISTER'
      ? 'Welcome to Swappy Hosting. Enter this one-time code to finish creating your account.'
      : input.purpose === 'LOGIN'
        ? 'Enter this one-time code to finish signing in to your Swappy account.'
        : input.purpose === 'EMAIL_CHANGE'
          ? 'Enter this one-time code to confirm this email address for your Swappy Hosting account.'
          : 'Enter this one-time code to verify your email address.';
  const minutes = Math.max(1, Math.round(input.expiresInSeconds / 60));
  const expiry = `This code expires in ${minutes} minute${minutes === 1 ? '' : 's'} and can be used once. Swappy staff will never ask for this code.`;
  const built = build({
    title: purposeLabel,
    subject: purposeLabel,
    preheader: `${intro} Code expires in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    intro,
    code: input.code,
    codeLabel: 'One-time verification code',
    note: expiry,
  });
  // OTP bodies should not add the generic "you can ignore it" line after the security warning.
  return {
    ...built,
    html: built.html.replace(/If you did not request this message, you can ignore it\./g, ''),
    text: built.text.replace(/If you did not request this message, you can ignore it\./g, ''),
  };
}

export function welcomeEmail(name: string): EmailContent {
  return build({
    title: 'Welcome to Swappy Hosting',
    subject: 'Welcome to Swappy Hosting',
    preheader: 'Your Swappy account is active and ready.',
    intro: `Hi ${name}, your account is active and your email is verified. You can now order VPS, RDP or game servers and manage them from your dashboard.`,
    rows: [
      { label: 'Account status', value: 'Verified' },
      { label: 'Next step', value: 'Choose a plan and deploy' },
    ],
    cta: { label: 'Open dashboard', url: `${appUrl()}/dashboard` },
    note: 'Keep your password and one-time codes private. Swappy staff will never ask for them.',
  });
}

export function passwordResetEmail(url: string): EmailContent {
  return build({
    title: 'Reset your Swappy password',
    subject: 'Reset your Swappy Hosting password',
    preheader: 'Use this one-time link within 60 minutes to choose a new password.',
    intro: 'We received a request to reset your Swappy Hosting password. Use the button below to choose a new password. This link expires in 60 minutes and works once.',
    cta: { label: 'Reset password', url },
    note: 'If you did not request this, ignore this email. Your password will not change.',
  });
}

export function passwordChangedEmail(input: { ip?: string | null }): EmailContent {
  return build({
    title: 'Your Swappy password was changed',
    subject: 'Your Swappy password was changed',
    preheader: 'Your password was updated and other sessions were signed out.',
    intro: 'Your account password was changed and all other sessions were signed out.',
    rows: input.ip ? [{ label: 'Request IP', value: input.ip }] : undefined,
    cta: { label: 'Secure my account', url: `${appUrl()}/forgot-password` },
    note: 'If you did not make this change, reset your password immediately and contact support.',
  });
}

export function emailChangeRequestedEmail(input: { name: string; newEmail: string }): EmailContent {
  return build({
    title: 'Email change requested',
    subject: 'Email change requested for your Swappy account',
    preheader: 'Someone asked to change the email address on your Swappy account.',
    intro: `Hi ${input.name}, a request was made to change the email address on your Swappy Hosting account to ${input.newEmail}.`,
    rows: [
      { label: 'Requested new email', value: input.newEmail },
      { label: 'Status', value: 'Waiting for confirmation code' },
    ],
    cta: { label: 'Review account security', url: `${appUrl()}/dashboard/security` },
    note: 'Your email will not change until the code sent to the new address is entered. If you did not request this, change your password and contact support immediately.',
  });
}

export function emailChangedEmail(input: { name: string; oldEmail: string; newEmail: string }): EmailContent {
  return build({
    title: 'Your Swappy email address was changed',
    subject: 'Your Swappy email address was changed',
    preheader: 'The email address on your Swappy account was updated.',
    intro: `Hi ${input.name}, the email address on your Swappy Hosting account was changed from ${input.oldEmail} to ${input.newEmail}. Other sessions were signed out.`,
    rows: [
      { label: 'Previous email', value: input.oldEmail },
      { label: 'New email', value: input.newEmail },
    ],
    cta: { label: 'Review account security', url: `${appUrl()}/dashboard/security` },
    note: 'If you did not make this change, reset your password and contact support immediately.',
  });
}

export function newLoginEmail(input: { ip?: string | null; time?: Date }): EmailContent {
  return build({
    title: 'New Swappy sign-in',
    subject: 'New sign-in to your Swappy account',
    preheader: 'A new session was started on your Swappy account.',
    intro: 'A new session was started on your account.',
    rows: [
      { label: 'Time', value: (input.time ?? new Date()).toUTCString() },
      ...(input.ip ? [{ label: 'IP address', value: input.ip }] : []),
    ],
    cta: { label: 'Review account security', url: `${appUrl()}/dashboard/security` },
    note: 'If this was not you, change your password and sign out all sessions from Security.',
  });
}

export function orderConfirmationEmail(input: { name: string; orderNumber: string; total: string; product: string }): EmailContent {
  return build({
    title: `Order ${input.orderNumber} received`,
    subject: `Swappy order ${input.orderNumber} received`,
    preheader: `Order ${input.orderNumber} for ${input.product} was received.`,
    intro: `Hi ${input.name}, we received your order. It will be processed after payment is verified.`,
    rows: [
      { label: 'Order', value: input.orderNumber },
      { label: 'Product', value: input.product },
      { label: 'Total', value: input.total },
    ],
    cta: { label: 'View orders', url: `${appUrl()}/dashboard/services` },
    note: 'You will receive another email when your payment is confirmed.',
  });
}

export function paymentConfirmationEmail(input: { name: string; orderNumber: string; amount: string; method: string }): EmailContent {
  return build({
    title: `Payment confirmed for ${input.orderNumber}`,
    subject: `Payment confirmed for Swappy order ${input.orderNumber}`,
    preheader: `Payment of ${input.amount} was verified.`,
    intro: `Hi ${input.name}, your payment was verified and your order is now being processed.`,
    rows: [
      { label: 'Order', value: input.orderNumber },
      { label: 'Amount', value: input.amount },
      { label: 'Method', value: input.method },
    ],
    cta: { label: 'Open services', url: `${appUrl()}/dashboard/services` },
    note: 'Provisioning usually completes within a few minutes. We will email you when your service is ready.',
  });
}

export function walletEmail(input: { name: string; direction: 'credit' | 'debit'; amount: string; description: string; balance: string }): EmailContent {
  const credit = input.direction === 'credit';
  return build({
    title: `Swappy wallet ${credit ? 'credited' : 'debited'}`,
    subject: `Wallet ${credit ? 'credited' : 'debited'}: ${input.amount}`,
    preheader: `Your Swappy wallet was ${credit ? 'credited' : 'debited'} by ${input.amount}.`,
    intro: `Hi ${input.name}, your Swappy wallet was ${credit ? 'credited' : 'debited'}.`,
    rows: [
      { label: 'Amount', value: input.amount },
      { label: 'Reason', value: input.description },
      { label: 'New balance', value: input.balance },
    ],
    cta: { label: 'View wallet', url: `${appUrl()}/dashboard/wallet` },
    note: 'Wallet funds are prepaid credit for Swappy services.',
  });
}

export function withdrawalUpdateEmail(input: {
  name: string;
  amount: string;
  status: 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED';
  method?: string | null;
  adminNote?: string | null;
}): EmailContent {
  const statusLabel = input.status === 'PENDING' ? 'request received' : input.status === 'APPROVED' ? 'approved' : input.status === 'PAID' ? 'paid' : 'rejected';
  const intro =
    input.status === 'PENDING'
      ? `Hi ${input.name}, we received your withdrawal request. The amount is held in your wallet while our team reviews it.`
      : input.status === 'APPROVED'
        ? `Hi ${input.name}, your withdrawal request was approved and is being prepared for payout.`
        : input.status === 'PAID'
          ? `Hi ${input.name}, your withdrawal was marked as paid. Check your payout account for the transfer.`
          : `Hi ${input.name}, your withdrawal request was rejected and the held amount was returned to your Swappy wallet.`;
  return build({
    title: `Withdrawal ${statusLabel}`,
    subject: `Swappy withdrawal ${statusLabel}: ${input.amount}`,
    preheader: intro,
    intro,
    rows: [
      { label: 'Amount', value: input.amount },
      { label: 'Status', value: input.status },
      ...(input.method ? [{ label: 'Payout method', value: input.method }] : []),
      ...(input.adminNote ? [{ label: 'Admin note', value: input.adminNote }] : []),
    ],
    cta: { label: 'View wallet', url: `${appUrl()}/dashboard/wallet` },
    note: 'Never share wallet passwords or one-time codes with anyone.',
  });
}

export function serviceActivatedEmail(input: { name: string; serviceName: string; link?: string }): EmailContent {
  return build({
    title: `${input.serviceName} is active`,
    subject: `Your Swappy service is active: ${input.serviceName}`,
    preheader: `${input.serviceName} was provisioned and is ready to use.`,
    intro: `Hi ${input.name}, your service is ready. You can manage power, console and credentials from your dashboard.`,
    rows: [
      { label: 'Service', value: input.serviceName },
      { label: 'Status', value: 'Active' },
    ],
    cta: { label: 'Manage service', url: `${appUrl()}/${(input.link ?? 'dashboard/services').replace(/^\/+/, '')}` },
    note: 'Server credentials are never included in email. Sign in to your dashboard to view them.',
  });
}

export function serverCredentialsEmail(input: { name: string; serviceName: string; link?: string }): EmailContent {
  return build({
    title: `Server details ready: ${input.serviceName}`,
    subject: `Server details ready: ${input.serviceName}`,
    preheader: `Connection details for ${input.serviceName} are ready in your dashboard.`,
    intro: `Hi ${input.name}, the connection details for your server are ready. For security, credentials are never included in email. Sign in and open your service to reveal them.`,
    rows: [
      { label: 'Service', value: input.serviceName },
      { label: 'Status', value: 'Active' },
    ],
    cta: { label: 'Open service', url: `${appUrl()}/${(input.link ?? 'dashboard/services').replace(/^\/+/, '')}` },
    note: 'Never share your server password. Swappy staff will never ask for it by email.',
  });
}

/** Alias used for VPS/RDP provisioning completion notifications. */
export function vpsRdpProvisionedEmail(input: { name: string; serviceName: string; link?: string; ipAddress?: string | null }): EmailContent {
  const base = serviceActivatedEmail(input);
  if (!input.ipAddress) return base;
  return build({
    title: `${input.serviceName} provisioning complete`,
    subject: `Your VPS/RDP is ready: ${input.serviceName}`,
    preheader: `${input.serviceName} is active. Connection details are ready in your dashboard.`,
    intro: `Hi ${input.name}, your VPS/RDP service is active and ready to use. Sign in to your dashboard to view your login credentials.`,
    rows: [
      { label: 'Service', value: input.serviceName },
      { label: 'IP address', value: input.ipAddress },
      { label: 'Status', value: 'Active' },
    ],
    cta: { label: 'Open service', url: `${appUrl()}/${(input.link ?? 'dashboard/services').replace(/^\/+/, '')}` },
    note: 'Never share your server password. Swappy staff will never ask for it by email.',
  });
}

export function renewalReminderEmail(input: { name: string; serviceName: string; dueDate: string; amount: string }): EmailContent {
  return build({
    title: `Renewal reminder: ${input.serviceName}`,
    subject: `Renewal reminder: ${input.serviceName}`,
    preheader: `${input.serviceName} renews on ${input.dueDate}.`,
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
    subject: `Swappy service expired: ${input.serviceName}`,
    preheader: `${input.serviceName} passed its renewal and grace period.`,
    intro: `Hi ${input.name}, your service passed its renewal and grace period and was suspended. Renew it to restore service.`,
    rows: [
      { label: 'Service', value: input.serviceName },
      { label: 'Due date', value: input.dueDate },
    ],
    cta: { label: 'Renew now', url: `${appUrl()}/dashboard/renewals` },
    note: 'Data may be removed after a reasonable grace period.',
  });
}

export function refundEmail(input: { name: string; orderNumber: string; amount: string }): EmailContent {
  return build({
    title: `Refund processed for ${input.orderNumber}`,
    subject: `Swappy refund processed: ${input.amount}`,
    preheader: `Your refund of ${input.amount} was credited to your wallet.`,
    intro: `Hi ${input.name}, your order was refunded to your Swappy wallet.`,
    rows: [
      { label: 'Order', value: input.orderNumber },
      { label: 'Refund amount', value: input.amount },
    ],
    cta: { label: 'View wallet', url: `${appUrl()}/dashboard/wallet` },
  });
}

export function refundRejectedEmail(input: { name: string; orderNumber: string; reason?: string | null }): EmailContent {
  return build({
    title: `Refund request not approved for ${input.orderNumber}`,
    subject: `Swappy refund request update: ${input.orderNumber}`,
    preheader: `Your refund request for order ${input.orderNumber} was not approved.`,
    intro: `Hi ${input.name}, your refund request for order ${input.orderNumber} was reviewed and was not approved.`,
    rows: [
      { label: 'Order', value: input.orderNumber },
      { label: 'Decision', value: 'Not approved' },
      ...(input.reason ? [{ label: 'Reason', value: input.reason }] : []),
    ],
    cta: { label: 'View invoice', url: `${appUrl()}/dashboard/invoices` },
    note: 'Reply to your invoice support ticket if you need more details.',
  });
}

export function adminInviteEmail(input: { name: string; inviterName: string; roleName: string; link: string }): EmailContent {
  return build({
    title: 'You are invited to the Swappy admin team',
    subject: 'You are invited to the Swappy admin team',
    preheader: `${input.inviterName} invited you to join Swappy Hosting as ${input.roleName}.`,
    intro: `Hi ${input.name}, ${input.inviterName} invited you to join the Swappy Hosting admin console as ${input.roleName}.`,
    rows: [
      { label: 'Role', value: input.roleName },
      { label: 'Invited by', value: input.inviterName },
      { label: 'Invitation expiry', value: '72 hours' },
    ],
    cta: { label: 'Accept administrator invitation', url: input.link },
    note: 'This link can be used once. After you set your password, sign in at the administrator sign-in page with your email and password. Two-factor authentication is optional in your security settings.',
  });
}

export function ticketReplyEmail(input: { name: string; ticketNumber: string; subject: string; actorName: string; preview?: string | null; link?: string }): EmailContent {
  return build({
    title: `New reply on ${input.ticketNumber}`,
    subject: `Swappy support replied: ${input.subject}`,
    preheader: `${input.actorName} replied to your ticket ${input.ticketNumber}.`,
    intro: `Hi ${input.name}, ${input.actorName} from Swappy Support replied to your ticket "${input.subject}".`,
    ...(input.preview ? { rows: [{ label: 'Reply preview', value: input.preview }] } : {}),
    cta: { label: 'View ticket', url: `${appUrl()}${input.link ?? `/dashboard/tickets`}` },
    note: 'Reply from your dashboard to keep the conversation in one place.',
  });
}

export function serviceExpiringEmail(input: { name: string; serviceName: string; dueDate: string }): EmailContent {
  return expiryEmail({ name: input.name, serviceName: input.serviceName, dueDate: input.dueDate });
}

export function testEmail(input: { senderName?: string } = {}): EmailContent {
  return build({
    title: 'Swappy email delivery test',
    subject: 'Swappy Hosting email delivery test',
    preheader: 'This message confirms that Resend accepted a Swappy transactional email.',
    intro: `${input.senderName || 'Swappy Hosting'} email delivery is working. Resend accepted this message through the production email service.`,
    rows: [
      { label: 'Environment', value: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development' },
      { label: 'Time', value: new Date().toUTCString() },
    ],
    note: 'This is a test message requested by an administrator.',
  });
}
