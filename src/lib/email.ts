import nodemailer from 'nodemailer';
import { env } from './env';
import { brandEmailFrom } from './branding';
import { formatNaira } from './money';
import type { Tenant } from './types';

export type EmailTone = 'success' | 'warning' | 'danger' | 'info';
export type EmailProvider = 'brevo' | 'smtp' | 'none';

export interface EmailCta {
  label: string;
  url: string;
}

export interface EmailTemplateInput {
  tenant: Tenant;
  event: string;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
  cta?: EmailCta | null;
  recipientName?: string;
}

export interface EmailDeliveryResult {
  status: 'SENT' | 'FAILED' | 'SIMULATED';
  provider: EmailProvider;
  messageId?: string;
  error?: string;
}

export interface BrevoEmailInput {
  senderName: string;
  senderEmail: string;
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  tags?: string[];
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function emailAddressFrom(value: string | undefined): string {
  if (!value) return '';
  const match = value.match(/<([^>]+)>/);
  return (match?.[1] ?? value).trim();
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function eventPresentation(event: string): { tone: EmailTone; label: string; eyebrow: string } {
  const value = event.toLowerCase();
  const tone: EmailTone =
    /failed|rejected|declined|error|retry/.test(value)
      ? 'danger'
      : /success|approved|funded|paid|qualified|sold/.test(value)
        ? 'success'
        : /pending|submitted|review|stock|warning/.test(value)
          ? 'warning'
          : 'info';

  let label = 'Update';
  if (value === 'transaction.success') label = 'Successful';
  else if (value === 'transaction.failed') label = 'Failed';
  else if (value === 'transaction.pending') label = 'Processing';
  else if (value === 'wallet.funded') label = 'Wallet credited';
  else if (value === 'kyc.approved') label = 'Verified';
  else if (value === 'kyc.rejected') label = 'Action needed';
  else if (value === 'kyc.submitted') label = 'Received';
  else if (value === 'welcome') label = 'Welcome';
  else if (value === 'auth.verify_email') label = 'Verify email';
  else if (value === 'auth.email_verified') label = 'Email verified';
  else if (value === 'admin.broadcast') label = 'Announcement';
  else if (value === 'admin.email_test') label = 'Delivery test';
  else if (value === 'inventory.low_stock') label = 'Low stock';
  else if (value === 'inventory.pin_sold') label = 'PIN sold';
  else if (value === 'commission.earned') label = 'Commission earned';
  else if (value === 'referral.signup') label = 'New referral';

  const eyebrow = value.startsWith('transaction.')
    ? 'Transaction update'
    : value.startsWith('wallet.') || value.startsWith('kyc.')
      ? 'Account update'
      : value.startsWith('referral.') || value.startsWith('commission.')
        ? 'Rewards update'
        : value.startsWith('inventory.') || value.startsWith('provider.')
          ? 'Operations update'
          : value.startsWith('security.')
            ? 'Security update'
            : value === 'auth.verify_email' || value === 'auth.email_verified'
              ? 'Account security'
              : value === 'admin.broadcast'
              ? 'News & updates'
              : value === 'admin.email_test'
                ? 'Delivery check'
                : 'Notification';

  return { tone, label, eyebrow };
}

const TONE_STYLE: Record<EmailTone, { bg: string; fg: string; dot: string }> = {
  success: { bg: '#e8f7ee', fg: '#166534', dot: '#16a34a' },
  warning: { bg: '#fff7e6', fg: '#92400e', dot: '#f59e0b' },
  danger: { bg: '#fef0f0', fg: '#991b1b', dot: '#ef4444' },
  info: { bg: '#eaf2ff', fg: '#1e40af', dot: '#3b82f6' },
};

function bodyHtml(body: string): string {
  return body
    .split(/\n{2,}/)
    .map((paragraph) => `<p style="margin:0 0 13px;">${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function metadataRows(metadata?: Record<string, unknown>): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  if (!metadata) return rows;

  if (metadata.amountKobo !== undefined && Number.isFinite(Number(metadata.amountKobo))) {
    rows.push(['Amount', formatNaira(Number(metadata.amountKobo))]);
  }
  if (metadata.balanceKobo !== undefined && Number.isFinite(Number(metadata.balanceKobo))) {
    rows.push(['New balance', formatNaira(Number(metadata.balanceKobo))]);
  }
  if (metadata.service) rows.push(['Service', titleCase(String(metadata.service))]);
  if (metadata.recipient) rows.push(['Recipient', String(metadata.recipient)]);
  if (metadata.reference) rows.push(['Reference', String(metadata.reference)]);
  if (metadata.outcome) rows.push(['Status', titleCase(String(metadata.outcome))]);
  if (metadata.approved !== undefined) rows.push(['Decision', metadata.approved ? 'Approved' : 'Needs attention']);
  if (metadata.reason) rows.push(['Reason', String(metadata.reason)]);
  if (metadata.note) rows.push(['Note', String(metadata.note)]);
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Template                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Branded, responsive transactional email. All styling is inline so it renders
 * consistently in Gmail, Outlook and mobile mail clients. No external images
 * or fonts are used — the brand mark is a coloured initials tile.
 */
export function renderBrandEmail(input: EmailTemplateInput): string {
  const { tenant } = input;
  const brand = tenant.primaryColor || '#0F766E';
  const presentation = eventPresentation(input.event);
  const tone = TONE_STYLE[presentation.tone];
  const rows = metadataRows(input.metadata);
  const appUrl = env.appUrl.replace(/\/$/, '');
  const preheader = input.body.replace(/\s+/g, ' ').trim().slice(0, 150);
  const recipient = input.recipientName?.trim() || 'there';
  const supportEmail = tenant.supportEmail?.trim() || '';
  const supportPhone = tenant.supportPhone?.trim() || '';
  const supportHours = (tenant.settingsJson as { supportHours?: string } | null)?.supportHours?.trim() || '';
  const year = new Date().getFullYear();

  const details = rows.length > 0
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0;background:#f8fafc;border:1px solid #e6edf4;border-radius:14px;border-collapse:separate;overflow:hidden;">
        ${rows.map(([label, value], index) => `<tr>
          <td style="padding:11px 16px;${index < rows.length - 1 ? 'border-bottom:1px solid #edf2f7;' : ''}font:12px/1.4 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#64748b;">${escapeHtml(label)}</td>
          <td align="right" style="padding:11px 16px;${index < rows.length - 1 ? 'border-bottom:1px solid #edf2f7;' : ''}font:600 12.5px/1.4 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;word-break:break-word;">${escapeHtml(value)}</td>
        </tr>`).join('')}
      </table>`
    : '';

  const cta = input.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="email-cta" style="margin-top:26px;">
        <tr><td style="border-radius:12px;background:${brand};">
          <a href="${escapeHtml(input.cta.url)}" style="display:inline-block;padding:13px 22px;border-radius:12px;background:${brand};color:#ffffff;text-decoration:none;font:700 14px/1.2 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">${escapeHtml(input.cta.label)} &rarr;</a>
        </td></tr>
      </table>`
    : '';

  const supportLine = [
    supportEmail
      ? `email <a href="mailto:${escapeHtml(supportEmail)}" style="color:${brand};text-decoration:none;font-weight:600;">${escapeHtml(supportEmail)}</a>`
      : '',
    supportPhone ? escapeHtml(supportPhone) : '',
  ].filter(Boolean).join(' or ');

  return `<!doctype html>
<html lang="en" style="color-scheme:light only;">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(input.title)}</title>
  <style>
    @media only screen and (max-width:620px) {
      .email-container { width:100% !important; border-radius:18px !important; }
      .email-pad { padding-left:22px !important; padding-right:22px !important; }
      .email-header { padding:20px 22px !important; }
      .email-title { font-size:22px !important; }
      .email-badge { display:none !important; }
      .email-cta a { display:block !important; text-align:center !important; }
      .email-footer { padding-left:22px !important; padding-right:22px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#eef3f7;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef3f7;">
    <tr>
      <td align="center" style="padding:32px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="email-container" style="width:600px;max-width:600px;background:#ffffff;border:1px solid #e1e8ef;border-radius:24px;overflow:hidden;box-shadow:0 18px 50px rgba(15,23,42,.08);">
          <tr><td style="height:6px;line-height:6px;font-size:0;background:${brand};">&nbsp;</td></tr>
          <tr>
            <td class="email-header" style="background:${brand};padding:24px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="48" valign="middle">
                    <div style="width:46px;height:46px;border-radius:14px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.25);text-align:center;line-height:46px;font:800 17px/46px -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#ffffff;">${escapeHtml(initials(tenant.name))}</div>
                  </td>
                  <td valign="middle" style="padding-left:13px;">
                    <div style="font:800 18px/1.25 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#ffffff;">${escapeHtml(tenant.name)}</div>
                    <div style="font:12px/1.4 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:rgba(255,255,255,.78);margin-top:2px;">${escapeHtml(tenant.tagline || 'Instant VTU services')}</div>
                  </td>
                  <td align="right" valign="middle" class="email-badge">
                    <span style="display:inline-block;padding:7px 11px;border-radius:999px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);font:700 10px/1 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#ffffff;">${escapeHtml(presentation.label)}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:34px 32px 10px;">
              <div style="margin-bottom:14px;">
                <span style="display:inline-block;padding:5px 10px;border-radius:999px;background:${tone.bg};color:${tone.fg};font:700 10.5px/1 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase;"><span style="color:${tone.dot};">&#9679;</span>&nbsp; ${escapeHtml(presentation.label)}</span>
              </div>
              <div style="font:700 10.5px/1.3 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:${brand};">${escapeHtml(presentation.eyebrow)}</div>
              <h1 class="email-title" style="margin:10px 0 16px;font:800 25px/1.28 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;letter-spacing:-.5px;color:#0f172a;">${escapeHtml(input.title)}</h1>
              <div style="font:15px/1.7 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#475569;">
                <p style="margin:0 0 13px;">Hi ${escapeHtml(recipient)},</p>
                ${bodyHtml(input.body)}
              </div>
              ${details}
              ${cta}
            </td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:8px 32px 0;">
              <div style="margin-top:24px;padding:18px 20px;border-radius:14px;background:#f8fafc;border:1px solid #edf2f7;">
                <div style="font:700 12.5px/1.4 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">Need a hand?</div>
                <div style="margin-top:4px;font:12px/1.7 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#64748b;">
                  Our team is happy to help — reply to this email${supportLine ? `, or reach us at ${supportLine}` : ''}.${supportHours ? `<br>${escapeHtml(supportHours)}` : ''}
                </div>
              </div>
            </td>
          </tr>
          <tr>
            <td class="email-footer" style="padding:0 32px 30px;">
              <div style="margin-top:24px;border-top:1px solid #eef2f6;padding-top:18px;font:11px/1.7 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#94a3b8;">
                ${tenant.address ? `${escapeHtml(tenant.address)}<br>` : ''}
                You received this email because you have an account with ${escapeHtml(tenant.name)}.
                <a href="${escapeHtml(`${appUrl}/dashboard/profile`)}" style="color:${brand};text-decoration:none;font-weight:600;">Manage email preferences</a>
              </div>
            </td>
          </tr>
        </table>
        <div style="max-width:600px;margin:14px auto 0;padding:0 12px;text-align:center;font:10.5px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#94a3b8;">
          &copy; ${year} ${escapeHtml(tenant.name)}. Sent with care by TekB.
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* -------------------------------------------------------------------------- */
/* Delivery                                                                    */
/* -------------------------------------------------------------------------- */

export function emailProviderStatus(): {
  provider: EmailProvider;
  configured: boolean;
  senderEmail: string;
  senderName: string;
} {
  const senderEmail = env.brevo.senderEmail || emailAddressFrom(env.smtp.from);
  const smtpReady = Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
  const provider: EmailProvider = env.brevo.apiKey && senderEmail ? 'brevo' : smtpReady ? 'smtp' : 'none';
  return {
    provider,
    configured: provider !== 'none',
    senderEmail,
    senderName: env.brevo.senderName || 'TekB',
  };
}

export function buildBrevoPayload(input: BrevoEmailInput) {
  return {
    sender: { name: input.senderName, email: input.senderEmail },
    to: [{ email: input.to, ...(input.toName ? { name: input.toName } : {}) }],
    subject: input.subject,
    htmlContent: input.html,
    textContent: input.text,
    ...(input.replyTo ? { replyTo: { email: input.replyTo } } : {}),
    ...(input.tags?.length ? { tags: input.tags.slice(0, 10).map((tag) => tag.slice(0, 64)) } : {}),
  };
}

async function sendViaBrevo(input: BrevoEmailInput): Promise<EmailDeliveryResult> {
  try {
    const response = await fetch(env.brevo.apiUrl, {
      method: 'POST',
      headers: {
        'api-key': env.brevo.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(buildBrevoPayload(input)),
      signal: AbortSignal.timeout(12_000),
    });
    const payload = (await response.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
    if (!response.ok) {
      const error = payload.message ?? payload.code ?? `Brevo HTTP ${response.status}`;
      console.error('[email] Brevo delivery failed', error);
      return { status: 'FAILED', provider: 'brevo', error };
    }
    return { status: 'SENT', provider: 'brevo', messageId: payload.messageId };
  } catch (error) {
    console.error('[email] Brevo request failed', (error as Error).message);
    return { status: 'FAILED', provider: 'brevo', error: (error as Error).message };
  }
}

let transporter: nodemailer.Transporter | null = null;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: { user: env.smtp.user, pass: env.smtp.pass },
    });
  }
  return transporter;
}

async function sendViaSmtp(input: BrevoEmailInput): Promise<EmailDeliveryResult> {
  try {
    const info = await getTransporter().sendMail({
      from: brandEmailFrom(input.senderName, env.smtp.from),
      to: input.toName ? `"${input.toName.replace(/["\\\r\n]/g, '')}" <${input.to}>` : input.to,
      replyTo: input.replyTo,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return { status: 'SENT', provider: 'smtp', messageId: info.messageId };
  } catch (error) {
    console.error('[email] SMTP delivery failed', (error as Error).message);
    return { status: 'FAILED', provider: 'smtp', error: (error as Error).message };
  }
}

export async function sendNotificationEmail(input: EmailTemplateInput & { to: string; toName?: string; subject?: string; html?: string }): Promise<EmailDeliveryResult> {
  const status = emailProviderStatus();
  if (status.provider === 'none') return { status: 'SIMULATED', provider: 'none' };

  const html = input.html ?? renderBrandEmail(input);
  const message: BrevoEmailInput = {
    senderName: input.tenant.name,
    senderEmail: status.senderEmail,
    to: input.to,
    toName: input.toName,
    subject: input.subject ?? `${input.tenant.name}: ${input.title}`,
    html,
    text: `${input.title}\n\n${input.body}`,
    replyTo: input.tenant.supportEmail ?? undefined,
    tags: ['tekb', input.tenant.slug, input.event.replace(/[^a-z0-9._-]/gi, '-')],
  };

  return status.provider === 'brevo' ? sendViaBrevo(message) : sendViaSmtp(message);
}
