import { and, eq, inArray } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import webpush from 'web-push';
import { db, withTransaction } from '@/db';
import { deviceTokens, notifications, pushSubscriptions, tenants, users } from '@/db/schema';
import { env } from './env';
import { sendWhatsappText } from './messaging';
import { formatNaira } from './money';
import { NOTIFICATION_EVENTS, type NotificationEvent } from './constants';
import { brandEmailFrom } from './branding';
import type { Tenant, User } from './types';

export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH' | 'WHATSAPP';

export interface NotifyInput {
  tenantId: string;
  userId: string;
  event: NotificationEvent | string;
  title: string;
  body: string;
  channels?: NotificationChannel[];
  metadata?: Record<string, unknown>;
  emailHtml?: string;
}

interface ChannelFlags {
  email: boolean;
  sms: boolean;
  push: boolean;
  whatsapp: boolean;
}

const DEFAULT_CHANNELS: ChannelFlags = { email: false, sms: false, push: false, whatsapp: false };

function resolveChannels(tenant: Tenant, user: User, event: string): ChannelFlags {
  const tenantPrefs =
    (tenant.settingsJson?.notifications?.[event] as Partial<ChannelFlags> | undefined) ?? {};
  const merged = { ...DEFAULT_CHANNELS, ...tenantPrefs };
  return {
    email: merged.email && user.notifyEmail,
    sms: merged.sms && user.notifySms,
    push: merged.push && user.notifyPush,
    whatsapp: merged.whatsapp && user.notifyWhatsapp,
  };
}

function emailTemplate(tenant: Tenant, title: string, body: string, cta?: { label: string; url: string }) {
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f6f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6ebf1">
      <div style="background:${tenant.primaryColor};padding:22px 26px;color:#ffffff">
        <div style="font-size:18px;font-weight:700;letter-spacing:-0.2px">${tenant.name}</div>
        <div style="font-size:12px;opacity:.85;margin-top:2px">${tenant.tagline ?? 'Instant VTU services'}</div>
      </div>
      <div style="padding:26px">
        <h1 style="font-size:18px;margin:0 0 10px">${title}</h1>
        <p style="font-size:14px;line-height:1.65;color:#475569;margin:0 0 18px;white-space:pre-line">${body}</p>
        ${cta ? `<a href="${cta.url}" style="display:inline-block;background:${tenant.primaryColor};color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-size:14px;font-weight:600">${cta.label}</a>` : ''}
      </div>
      <div style="padding:16px 26px;border-top:1px solid #eef2f6;font-size:11px;color:#94a3b8">
        ${tenant.name} · ${tenant.supportEmail ?? ''} · ${tenant.supportPhone ?? ''}<br/>
        You are receiving this because you have an account on ${tenant.name}.
      </div>
    </div>
  </div>
</body></html>`;
}

function smtpConfigured(): boolean {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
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

async function deliverEmail(input: { from: string; to: string; subject: string; html: string; text: string }) {
  if (!smtpConfigured()) return 'SIMULATED' as const;
  try {
    await getTransporter().sendMail({
      from: input.from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return 'SENT' as const;
  } catch (error) {
    console.error('[notifications] email failed', (error as Error).message);
    return 'FAILED' as const;
  }
}

async function deliverSms(to: string, message: string) {
  if (!env.termii.apiKey) return 'SIMULATED' as const;
  try {
    const response = await fetch(`${env.termii.baseUrl}/api/sms/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: env.termii.apiKey,
        to: to.replace(/^0/, '234'),
        from: env.termii.senderId,
        sms: message,
        type: 'plain',
        channel: 'generic',
      }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? ('SENT' as const) : ('FAILED' as const);
  } catch {
    return 'FAILED' as const;
  }
}

async function deliverPush(userId: string, title: string, body: string, url = '/dashboard') {
  if (!env.vapid.publicKey || !env.vapid.privateKey) return [{ id: null, status: 'SIMULATED' as const }];
  webpush.setVapidDetails(env.vapid.subject, env.vapid.publicKey, env.vapid.privateKey);
  const subscriptions = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  if (subscriptions.length === 0) return [{ id: null, status: 'SIMULATED' as const }];

  const outcomes: Array<{ id: string | null; status: 'SENT' | 'FAILED' }> = [];
  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ title, body, url }),
          { TTL: 3600 },
        );
        outcomes.push({ id: sub.id, status: 'SENT' });
      } catch (error) {
        outcomes.push({ id: sub.id, status: 'FAILED' });
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
        }
      }
    }),
  );
  // Device tokens for the Android app are dispatched by the native build's
  // FCM bridge; we record them so a server-side FCM sender can be enabled.
  await db.select({ id: deviceTokens.id }).from(deviceTokens).where(eq(deviceTokens.userId, userId));
  return outcomes.length > 0 ? outcomes : [{ id: null, status: 'SIMULATED' as const }];
}

/**
 * Persists + dispatches notifications across all channels. Delivery failures
 * never fail the originating business operation.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
    const [user] = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
    if (!tenant || !user) return;

    const flags = resolveChannels(tenant, user, input.event);
    const requested = input.channels;
    const channels: NotificationChannel[] = requested?.length
      ? requested
      : ['IN_APP', ...(flags.email ? (['EMAIL'] as const) : []), ...(flags.sms ? (['SMS'] as const) : []), ...(flags.push ? (['PUSH'] as const) : []), ...(flags.whatsapp ? (['WHATSAPP'] as const) : [])];

    const rows = await withTransaction(async (tx) => {
      const created = [];
      for (const channel of new Set(channels)) {
        const [row] = await tx
          .insert(notifications)
          .values({
            tenantId: input.tenantId,
            userId: input.userId,
            event: input.event,
            title: input.title,
            body: input.body,
            channel,
            status: channel === 'IN_APP' ? 'SENT' : 'QUEUED',
            sentAt: channel === 'IN_APP' ? new Date() : null,
            metadataJson: input.metadata ?? null,
          })
          .returning();
        created.push(row);
      }
      return created;
    });

    await Promise.allSettled(
      rows.map(async (row) => {
        let status: string = 'SENT';
        if (row.channel === 'EMAIL') {
          status = await deliverEmail({
            from: brandEmailFrom(tenant.name, env.smtp.from),
            to: user.email,
            subject: `${tenant.name}: ${input.title}`,
            html: input.emailHtml ?? emailTemplate(tenant, input.title, input.body),
            text: `${input.title}\n\n${input.body}`,
          });
        } else if (row.channel === 'SMS') {
          status = await deliverSms(user.phone, `${tenant.name}: ${input.title}. ${input.body}`.slice(0, 300));
        } else if (row.channel === 'PUSH') {
          const results = await deliverPush(user.id, input.title, input.body);
          status = results.some((r) => r.status === 'SENT') ? 'SENT' : results[0]?.status ?? 'SIMULATED';
        } else if (row.channel === 'WHATSAPP') {
          const config = await sendWhatsappText(
            input.tenantId,
            user.phone.startsWith('0') ? `234${user.phone.slice(1)}` : user.phone,
            `${input.title}\n\n${input.body}`,
          );
          status = config.simulated ? 'SIMULATED' : config.ok ? 'SENT' : 'FAILED';
        }
        await withTransaction(async (tx) =>
          tx
            .update(notifications)
            .set({ status, sentAt: new Date() })
            .where(eq(notifications.id, row.id)),
        );
      }),
    );
  } catch (error) {
    console.error('[notifications] dispatch failed', (error as Error).message);
  }
}

/**
 * Sends an in-app operational alert to every active staff member of a tenant.
 * Used for inventory sales and provider failovers that need human awareness.
 */
export async function notifyAdmins(input: {
  tenantId: string;
  event: NotificationEvent | string;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const staff = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.tenantId, input.tenantId),
          inArray(users.role, ['SUPER_ADMIN', 'ADMIN', 'STAFF']),
          eq(users.status, 'ACTIVE'),
        ),
      );
    await Promise.allSettled(
      staff.map((member) =>
        notify({
          tenantId: input.tenantId,
          userId: member.id,
          event: input.event,
          title: input.title,
          body: input.body,
          channels: ['IN_APP'],
          metadata: input.metadata,
        }),
      ),
    );
  } catch (error) {
    console.error('[notifications] admin alert failed', (error as Error).message);
  }
}

/* -------------------------------------------------------------------------- */
/* Message templates                                                           */
/* -------------------------------------------------------------------------- */

export async function notifyWelcome(tenantId: string, user: User) {
  await notify({
    tenantId,
    userId: user.id,
    event: NOTIFICATION_EVENTS.WELCOME,
    title: 'Welcome aboard 🎉',
    body: `Hi ${user.firstName}, your ${'account'} is ready. Fund your wallet, verify your KYC and start enjoying instant data, airtime, bills and PINs at the best rates.`,
    channels: ['IN_APP', 'EMAIL'],
  });
}

export async function notifyKycSubmitted(tenantId: string, userId: string) {
  await notify({
    tenantId,
    userId,
    event: NOTIFICATION_EVENTS.KYC_SUBMITTED,
    title: 'KYC submitted',
    body: 'We received your KYC details and our compliance team is reviewing them. You will be notified as soon as verification is complete.',
    channels: ['IN_APP', 'EMAIL'],
  });
}

export async function notifyKycDecision(tenantId: string, userId: string, approved: boolean, note?: string | null) {
  await notify({
    tenantId,
    userId,
    event: approved ? NOTIFICATION_EVENTS.KYC_APPROVED : NOTIFICATION_EVENTS.KYC_REJECTED,
    title: approved ? 'KYC verified ✅' : 'KYC needs attention',
    body: approved
      ? 'Your identity has been verified. A dedicated wallet funding account number has been reserved for you — view it on your wallet page.'
      : `We could not verify your KYC. ${note ?? 'Please re-submit with correct details.'}`,
    channels: ['IN_APP', 'EMAIL', 'PUSH'],
    metadata: { approved, note },
  });
}

export async function notifyWalletFunded(tenantId: string, userId: string, amountKobo: number, balanceKobo: number, reference: string) {
  await notify({
    tenantId,
    userId,
    event: NOTIFICATION_EVENTS.WALLET_FUNDED,
    title: `Wallet credited with ${formatNaira(amountKobo)}`,
    body: `Your wallet was funded successfully.\n\nAmount: ${formatNaira(amountKobo)}\nNew balance: ${formatNaira(balanceKobo)}\nReference: ${reference}`,
    channels: ['IN_APP', 'EMAIL', 'PUSH'],
    metadata: { amountKobo, balanceKobo, reference },
  });
}

export async function notifyTransaction(
  tenantId: string,
  userId: string,
  outcome: 'SUCCESS' | 'FAILED' | 'PENDING',
  data: { service: string; recipient: string; amountKobo: number; reference: string; reason?: string },
) {
  const titles = {
    SUCCESS: 'Transaction successful ✅',
    FAILED: 'Transaction failed — you were not charged',
    PENDING: 'Transaction processing',
  };
  const event =
    outcome === 'SUCCESS'
      ? NOTIFICATION_EVENTS.TRANSACTION_SUCCESS
      : outcome === 'FAILED'
        ? NOTIFICATION_EVENTS.TRANSACTION_FAILED
        : NOTIFICATION_EVENTS.TRANSACTION_PENDING;
  await notify({
    tenantId,
    userId,
    event,
    title: titles[outcome],
    body: `${data.service} · ${data.recipient}\nAmount: ${formatNaira(data.amountKobo)}\nReference: ${data.reference}${data.reason ? `\nReason: ${data.reason}` : ''}${outcome === 'FAILED' ? '\nYour wallet has been refunded automatically.' : ''}`,
    channels: ['IN_APP', 'EMAIL', 'PUSH'],
    metadata: { ...data, outcome },
  });
}

export async function notifyCommission(tenantId: string, userId: string, amountKobo: number) {
  await notify({
    tenantId,
    userId,
    event: NOTIFICATION_EVENTS.COMMISSION_EARNED,
    title: 'Referral commission earned',
    body: `You earned ${formatNaira(amountKobo)} from a referral transaction. It has been added to your referral earnings.`,
    channels: ['IN_APP', 'PUSH'],
  });
}

export async function notifyReferralSignup(tenantId: string, referrerId: string, name: string) {
  await notify({
    tenantId,
    userId: referrerId,
    event: NOTIFICATION_EVENTS.REFERRAL_SIGNUP,
    title: 'New referral joined',
    body: `${name} signed up with your referral code. You will earn commission when they complete qualifying transactions.`,
    channels: ['IN_APP', 'PUSH'],
  });
}
