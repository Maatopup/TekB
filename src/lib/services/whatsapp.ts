import { and, desc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import {
  providers,
  supportContacts,
  users,
  whatsappMessages,
  whatsappSessions,
  type TenantSettings,
} from '@/db/schema';
import { sendWhatsappText } from '@/lib/messaging';
import { env } from '@/lib/env';
import { tenantPublicUrl } from '@/lib/public-url';
import { formatNaira } from '@/lib/money';
import { normalizeNigerianPhone, toWhatsappId } from '@/lib/validation';
import { getWalletForUser } from './wallet';
import { purchase } from './purchase';
import { listTransactions } from './purchase';
import { getReservedAccount } from './payvessel';
import { NETWORK_META, NETWORKS } from '@/lib/constants';
import type { Tenant, User } from '@/lib/types';

const SESSION_TIMEOUT_MINUTES = 30;

type BotState =
  | 'NEW'
  | 'MENU'
  | 'DATA_NETWORK'
  | 'DATA_PLAN'
  | 'DATA_PHONE'
  | 'AIRTIME_NETWORK'
  | 'AIRTIME_AMOUNT'
  | 'AIRTIME_PHONE'
  | 'CONFIRM'
  | 'SUPPORT';

interface BotContext {
  network?: string;
  planCode?: string;
  planName?: string;
  amountKobo?: number;
  phone?: string;
  service?: 'DATA' | 'AIRTIME';
  updatedAt?: string;
  [key: string]: unknown;
}

export { tenantPublicUrl } from '@/lib/public-url';

function settingsFor(tenant: Tenant): TenantSettings {
  return (tenant.settingsJson ?? {}) as TenantSettings;
}

function contactFooter(tenant: Tenant): string {
  const settings = settingsFor(tenant);
  const lines: string[] = [];
  if (tenant.supportPhone) lines.push(`📞 ${tenant.supportPhone}`);
  if (tenant.supportEmail) lines.push(`✉️ ${tenant.supportEmail}`);
  if (tenant.whatsappNumber) lines.push(`💬 https://wa.me/${tenant.whatsappNumber.replace(/\D/g, '')}`);
  if (settings.supportHours) lines.push(`🕒 ${settings.supportHours}`);
  return lines.join('\n');
}

function menuText(tenant: Tenant, balanceKobo?: number, includeContacts = true): string {
  const settings = settingsFor(tenant);
  const menu =
    settings.whatsapp?.menu ??
    'Reply with a number:\n1️⃣ Buy data\n2️⃣ Buy airtime\n3️⃣ Wallet balance\n4️⃣ Recent transactions\n5️⃣ Support\n6️⃣ Fund wallet\n7️⃣ Refer & earn\n\n0️⃣ Cancel';
  const base = balanceKobo === undefined ? menu : `Your wallet balance is *${formatNaira(balanceKobo)}*.\n\n${menu}`;
  const contacts = includeContacts ? contactFooter(tenant) : '';
  return contacts ? `${base}\n\n📇 *Contact us*\n${contacts}` : base;
}

async function reply(tenant: Tenant, waId: string, body: string) {
  const result = await sendWhatsappText(tenant.id, waId, body);
  await withTransaction(async (tx) =>
    tx.insert(whatsappMessages).values({
      tenantId: tenant.id,
      waId,
      direction: 'OUTBOUND',
      body,
      status: result.simulated ? 'SIMULATED' : result.ok ? 'SENT' : 'FAILED',
      messageId: result.messageId ?? null,
      payloadJson: result.error
        ? {
            error: result.error,
            errorHint: result.errorHint,
            errorTitle: result.errorTitle,
            errorDetail: result.errorDetail,
            errorCode: result.errorCode,
            errorSubcode: result.errorSubcode,
            errorType: result.errorType,
            traceId: result.traceId,
            httpStatus: result.httpStatus,
          }
        : null,
    }),
  );
}

async function findTenantForPhoneNumberId(phoneNumberId?: string): Promise<Tenant | null> {
  const { tenants } = await import('@/db/schema');
  if (phoneNumberId) {
    const rows = await db
      .select()
      .from(providers)
      .where(and(eq(providers.adapterKey, 'whatsapp'), eq(providers.kind, 'MESSAGING')));
    for (const provider of rows) {
      const config = (provider.configJson ?? {}) as Record<string, unknown>;
      if (String(config.phoneNumberId ?? '') === String(phoneNumberId)) {
        const [tenant] = await db.select().from(tenants).where(eq(tenants.id, provider.tenantId)).limit(1);
        if (tenant) return tenant;
      }
    }
  }
  const [fallback] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.slug, env.defaultTenantSlug))
    .limit(1);
  return fallback ?? null;
}

async function findUserByWhatsapp(tenantId: string, waId: string): Promise<User | null> {
  const phone = normalizeNigerianPhone(waId);
  if (!phone) return null;
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.phone, phone)))
    .limit(1);
  return user ?? null;
}

async function saveSession(input: {
  tenantId: string;
  waId: string;
  userId?: string | null;
  state: BotState;
  context?: BotContext;
}) {
  const existing = await db
    .select()
    .from(whatsappSessions)
    .where(and(eq(whatsappSessions.tenantId, input.tenantId), eq(whatsappSessions.waId, input.waId)))
    .limit(1);

  if (existing[0]) {
    await withTransaction(async (tx) =>
      tx
        .update(whatsappSessions)
        .set({
          state: input.state,
          contextJson: (input.context ?? {}) as Record<string, unknown>,
          lastMessageAt: new Date(),
          ...(input.userId !== undefined ? { userId: input.userId } : {}),
        })
        .where(eq(whatsappSessions.id, existing[0].id)),
    );
  } else {
    await withTransaction(async (tx) =>
      tx.insert(whatsappSessions).values({
        tenantId: input.tenantId,
        waId: input.waId,
        userId: input.userId ?? null,
        state: input.state,
        contextJson: (input.context ?? {}) as Record<string, unknown>,
      }),
    );
  }
}

function registerPrompt(tenant: Tenant): string {
  const url = `${tenantPublicUrl(tenant)}/register`;
  const contacts = contactFooter(tenant);
  return [
    `Welcome to *${tenant.name}* on WhatsApp 👋`,
    '',
    `To buy data, airtime and pay bills here, you need a ${tenant.name} account.`,
    '',
    `1. Register here 👉 ${url}`,
    '2. Use the *same phone number* you are chatting from',
    '3. Fund your wallet, then come back and type *MENU*',
    '',
    'Already registered? Make sure your profile phone matches this WhatsApp number.',
    contacts ? `\n📇 *Need help?*\n${contacts}` : 'Reply to this chat and our team will assist you.',
  ].join('\n');
}

/**
 * Core WhatsApp bot state machine. Sessions are stored per tenant + WhatsApp id,
 * so three different brands can run bots on the same codebase without leaks.
 */
export async function processInboundMessage(input: {
  tenant: Tenant;
  waId: string;
  text: string;
  messageId?: string;
}): Promise<string[]> {
  const { tenant } = input;
  const waId = input.waId.replace(/\D/g, '');
  const rawText = input.text.trim();
  const text = rawText.toLowerCase();
  const sent: string[] = [];

  const send = async (body: string) => {
    await reply(tenant, waId, body);
    sent.push(body);
  };

  const [session] = await db
    .select()
    .from(whatsappSessions)
    .where(and(eq(whatsappSessions.tenantId, tenant.id), eq(whatsappSessions.waId, waId)))
    .limit(1);

  const sessionFresh =
    session && Date.now() - session.lastMessageAt.getTime() < SESSION_TIMEOUT_MINUTES * 60_000;
  const state: BotState = sessionFresh ? (session.state as BotState) : 'NEW';
  const context: BotContext = sessionFresh ? ((session.contextJson ?? {}) as BotContext) : {};

  const user = session?.userId
    ? (await db.select().from(users).where(eq(users.id, session.userId)).limit(1))[0]
    : await findUserByWhatsapp(tenant.id, waId);

  if (!user) {
    await saveSession({ tenantId: tenant.id, waId, userId: null, state: 'NEW', context: {} });
    await send(registerPrompt(tenant));
    return sent;
  }

  if (user.status !== 'ACTIVE') {
    await send(
      `Your ${tenant.name} account is currently ${user.status.toLowerCase()}. Please contact support on ${
        tenant.supportPhone ?? tenant.whatsappNumber ?? 'our help desk'
      }.`,
    );
    return sent;
  }

  const wallet = await getWalletForUser(tenant.id, user.id);
  const firstName = user.firstName;
  const settings = settingsFor(tenant);

  const goMenu = async (stateName: BotState = 'MENU', ctx: BotContext = {}) => {
    await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: stateName, context: ctx });
    await send(menuText(tenant, wallet.balance));
  };

  /* ----------------------------- global commands ----------------------------- */
  if (['menu', 'hi', 'hello', 'hey', 'start', 'help'].includes(text)) {
    await goMenu();
    return sent;
  }
  if (text === '0' || text === 'cancel' || text === 'stop') {
    await goMenu();
    return sent;
  }
  if (text === '3' || text === 'balance' || text === 'wallet') {
    const account = await getReservedAccount(user.id);
    await send(
      [
        `💰 *Wallet balance:* ${formatNaira(wallet.balance)}`,
        account
          ? `🏦 Funding account: *${account.accountNumber}* (${account.bankName})\nAccount name: ${account.accountName}`
          : '🏦 You do not have a funding account yet. Complete KYC on your dashboard to get one.',
        '',
        menuText(tenant),
      ].join('\n'),
    );
    await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'MENU', context: {} });
    return sent;
  }
  if (text === '4' || text === 'history') {
    const { rows } = await listTransactions({ tenantId: tenant.id, userId: user.id, limit: 5, offset: 0 });
    const lines = rows.map(
      (row) =>
        `${row.status === 'SUCCESS' ? '✅' : row.status === 'FAILED' ? '❌' : '⏳'} ${row.service} · ${formatNaira(row.amount)} · ${row.reference}`,
    );
    await send(`🧾 *Recent transactions*\n\n${lines.join('\n') || 'No transactions yet.'}\n\n${menuText(tenant)}`);
    await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'MENU', context: {} });
    return sent;
  }
  if (['5', 'support', 'contact', 'contacts'].includes(text)) {
    const contacts = await db
      .select()
      .from(supportContacts)
      .where(and(eq(supportContacts.tenantId, tenant.id), eq(supportContacts.isActive, true)))
      .orderBy(supportContacts.sortOrder)
      .limit(4);
    const lines = contacts.map((c) => {
      const details = [`• *${c.label}* — ${c.name}`];
      if (c.whatsappNumber) details.push(`  WhatsApp: https://wa.me/${c.whatsappNumber.replace(/\D/g, '')}`);
      if (c.phone) details.push(`  Phone: ${c.phone}`);
      if (c.email) details.push(`  Email: ${c.email}`);
      if (c.availability) details.push(`  ${c.availability}`);
      return details.join('\n');
    });
    const details = lines.join('\n\n') || contactFooter(tenant) || 'Reply to this chat and our team will assist you.';
    await send(`🙋 *Customer support*\n\n${details}\n\n${menuText(tenant, undefined, false)}`);
    await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'MENU', context: {} });
    return sent;
  }
  if (text === '6' || text === 'fund') {
    const account = await getReservedAccount(user.id);
    const message = account
      ? `🏦 *Fund your wallet*\n\nBank: ${account.bankName}\nAccount number: *${account.accountNumber}*\nAccount name: ${account.accountName}\n\nTransfers are credited automatically within seconds.\n\n${menuText(tenant)}`
      : user.kycStatus === 'VERIFIED'
        ? `Complete one more step to get your funding account: open ${tenantPublicUrl(tenant)}/dashboard/wallet`
        : `Complete KYC on your dashboard to get a dedicated funding account:\n${tenantPublicUrl(tenant)}/dashboard/kyc\n\n${menuText(tenant)}`;
    await send(message);
    await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'MENU', context: {} });
    return sent;
  }
  if (text === '7' || text === 'referral' || text === 'refer') {
    const link = `${tenantPublicUrl(tenant)}/register?ref=${user.referralCode}`;
    await send(
      `🎁 *Refer & earn*\n\nShare your link and earn commission on every transaction your referrals make:\n${link}\n\nYour code: *${user.referralCode}*\n\n${menuText(tenant)}`,
    );
    await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'MENU', context: {} });
    return sent;
  }

  /* ------------------------------- state machine ----------------------------- */
  switch (state) {
    case 'DATA_NETWORK': {
      const index = Number(text) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= NETWORKS.length) {
        await send(`Choose a network by number:\n1️⃣ MTN\n2️⃣ Glo\n3️⃣ Airtel\n4️⃣ 9mobile\n\n0️⃣ Cancel`);
        return sent;
      }
      const network = NETWORKS[index];
      await sendDataPlans(tenant, waId, user.id, network, send);
      return sent;
    }
    case 'DATA_PLAN': {
      const { plans } = await import('@/db/schema');
      const network = context.network ?? 'MTN';
      const available = await db
        .select()
        .from(plans)
        .where(
          and(
            eq(plans.tenantId, tenant.id),
            eq(plans.service, 'DATA'),
            eq(plans.network, network),
            eq(plans.isActive, true),
          ),
        )
        .orderBy(plans.sortOrder)
        .limit(10);
      const index = Number(text) - 1;
      const plan = available[index];
      if (!plan) {
        await send('That plan is not available. Please choose from the list or reply 0 to cancel.');
        return sent;
      }
      await saveSession({
        tenantId: tenant.id,
        waId,
        userId: user.id,
        state: 'DATA_PHONE',
        context: { ...context, network, planCode: plan.code, planName: plan.name, amountKobo: plan.price },
      });
      await send(
        `📶 *${plan.name}* — ${formatNaira(plan.price)}\n\nEnter the phone number to receive the data (e.g. 08031234567), or reply *ME* to use ${user.phone}.`,
      );
      return sent;
    }
    case 'DATA_PHONE': {
      const phone = text === 'me' ? user.phone : normalizeNigerianPhone(rawText);
      if (!phone) {
        await send('That phone number looks invalid. Enter an 11-digit Nigerian number or reply *ME*.');
        return sent;
      }
      await saveSession({
        tenantId: tenant.id,
        waId,
        userId: user.id,
        state: 'CONFIRM',
        context: {
          ...context,
          phone,
          service: 'DATA',
        },
      });
      await send(
        `Please confirm your purchase:\n\n📶 *${context.planName ?? 'Data plan'}*\n📱 ${phone}\n💰 ${formatNaira(context.amountKobo ?? 0)}\n💼 Balance after: ${formatNaira(wallet.balance - (context.amountKobo ?? 0))}\n\nReply *YES* to pay, or *0* to cancel.`,
      );
      return sent;
    }
    case 'AIRTIME_NETWORK': {
      const index = Number(text) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= NETWORKS.length) {
        await send('Choose a network by number:\n1️⃣ MTN\n2️⃣ Glo\n3️⃣ Airtel\n4️⃣ 9mobile\n\n0️⃣ Cancel');
        return sent;
      }
      const network = NETWORKS[index];
      await saveSession({
        tenantId: tenant.id,
        waId,
        userId: user.id,
        state: 'AIRTIME_AMOUNT',
        context: { network, service: 'AIRTIME' },
      });
      await send(
        `📱 *${NETWORK_META[network].label} airtime*\n\nHow much airtime do you want? (₦50 – ₦50,000)\nExample: 500`,
      );
      return sent;
    }
    case 'AIRTIME_AMOUNT': {
      const amount = Number(text.replace(/[₦,\s]/g, ''));
      if (!Number.isFinite(amount) || amount < 50 || amount > 50_000) {
        await send('Enter an amount between ₦50 and ₦50,000. Example: 500');
        return sent;
      }
      await saveSession({
        tenantId: tenant.id,
        waId,
        userId: user.id,
        state: 'AIRTIME_PHONE',
        context: { ...context, amountKobo: Math.round(amount * 100) },
      });
      await send(`Enter the phone number to top up, or reply *ME* to use ${user.phone}.`);
      return sent;
    }
    case 'AIRTIME_PHONE': {
      const phone = text === 'me' ? user.phone : normalizeNigerianPhone(rawText);
      if (!phone) {
        await send('That phone number looks invalid. Enter an 11-digit Nigerian number or reply *ME*.');
        return sent;
      }
      await saveSession({
        tenantId: tenant.id,
        waId,
        userId: user.id,
        state: 'CONFIRM',
        context: { ...context, phone },
      });
      await send(
        `Please confirm:\n\n📱 *${NETWORK_META[(context.network ?? 'MTN') as keyof typeof NETWORK_META].label} airtime*\n📞 ${phone}\n💰 ${formatNaira(context.amountKobo ?? 0)}\n\nReply *YES* to pay, or *0* to cancel.`,
      );
      return sent;
    }
    case 'CONFIRM': {
      if (!['yes', 'y', '1', 'confirm', 'pay'].includes(text)) {
        await send('Reply *YES* to confirm payment, or *0* to cancel.');
        return sent;
      }
      if (!context.service || !context.phone || !context.amountKobo) {
        await goMenu();
        return sent;
      }
      await send('⏳ Processing your transaction, please hold on…');
      try {
        const result = await purchase(tenant, user, {
          service: context.service,
          planCode: context.planCode,
          network: context.network,
          recipient: context.phone,
          amount: context.amountKobo,
          channel: 'WHATSAPP',
          idempotencyKey: input.messageId ? `wa-${input.messageId}` : undefined,
        });
        if (result.status === 'SUCCESS') {
          const extra = result.pin
            ? `\n\n🔑 PIN: *${result.pin.pin}*\nSerial: ${result.pin.serial}`
            : result.token
              ? `\n\n⚡ Token: *${result.token}*`
              : '';
          await send(
            `✅ *Transaction successful*\n\n${result.service} · ${formatNaira(result.amountKobo)}\nRef: ${result.reference}${extra}\n\nWallet balance: ${formatNaira(wallet.balance - result.amountKobo)}`,
          );
        } else if (result.status === 'PROCESSING') {
          await send(
            `⏳ *Transaction processing*\n\nRef: ${result.reference}\nWe will confirm shortly. You will not be charged if it fails.`,
          );
        } else {
          await send(
            `❌ *Transaction failed*\n\n${result.message}\nRef: ${result.reference}\nYour wallet was refunded automatically.`,
          );
        }
      } catch (error) {
        await send(
          `⚠️ ${(error as Error).message || 'We could not complete that transaction.'}\n\nType *MENU* to try again.`,
        );
      }
      const fresh = await getWalletForUser(tenant.id, user.id);
      await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'MENU', context: {} });
      await send(menuText(tenant, fresh.balance));
      return sent;
    }
    case 'NEW':
    case 'MENU':
    case 'SUPPORT':
    default: {
      switch (text) {
        case '1':
          await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'DATA_NETWORK', context: {} });
          await send('Choose a network:\n1️⃣ MTN\n2️⃣ Glo\n3️⃣ Airtel\n4️⃣ 9mobile\n\n0️⃣ Cancel');
          return sent;
        case '2':
          await saveSession({ tenantId: tenant.id, waId, userId: user.id, state: 'AIRTIME_NETWORK', context: {} });
          await send('Choose a network:\n1️⃣ MTN\n2️⃣ Glo\n3️⃣ Airtel\n4️⃣ 9mobile\n\n0️⃣ Cancel');
          return sent;
        default:
          await goMenu();
          return sent;
      }
    }
  }
}

async function sendDataPlans(
  tenant: Tenant,
  waId: string,
  userId: string,
  network: string,
  send: (body: string) => Promise<void>,
) {
  const { plans } = await import('@/db/schema');
  const rows = await db
    .select()
    .from(plans)
    .where(
      and(
        eq(plans.tenantId, tenant.id),
        eq(plans.service, 'DATA'),
        eq(plans.network, network),
        eq(plans.isActive, true),
      ),
    )
    .orderBy(plans.sortOrder)
    .limit(10);

  if (rows.length === 0) {
    await send(`No ${network} plans are available right now. Reply 0 to return to the menu.`);
    return;
  }

  await saveSession({
    tenantId: tenant.id,
    waId,
    userId,
    state: 'DATA_PLAN',
    context: { network },
  });
  const lines = rows.map((plan, index) => `${index + 1}. ${plan.size ?? plan.name} — ${formatNaira(plan.price)} (${plan.validity ?? '30 days'})`);
  await send(`📶 *${network} data plans*\n\n${lines.join('\n')}\n\nReply with a number to choose, or 0 to cancel.`);
}

/* -------------------------------------------------------------------------- */
/* Webhook parsing                                                            */
/* -------------------------------------------------------------------------- */

export interface WhatsappWebhookResult {
  processed: number;
  tenantId?: string;
  replies: string[];
}

interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      value?: {
        messaging_product?: string;
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
        messages?: Array<{
          id?: string;
          from?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          interactive?: {
            button_reply?: { id?: string; title?: string };
            list_reply?: { id?: string; title?: string };
          };
          button?: { text?: string; payload?: string };
        }>;
        statuses?: unknown[];
      };
    }>;
  }>;
}

export async function handleWhatsappWebhook(payload: MetaWebhookPayload): Promise<WhatsappWebhookResult> {
  let processed = 0;
  let tenantId: string | undefined;
  const replies: string[] = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      const tenant = await findTenantForPhoneNumberId(phoneNumberId);
      if (!tenant) continue;
      tenantId = tenant.id;

      for (const message of value?.messages ?? []) {
        const waId = (message.from ?? '').replace(/\D/g, '');
        if (!waId) continue;
        const externalMessageId = message.id?.trim() || null;
        const text =
          message.text?.body ??
          message.interactive?.button_reply?.title ??
          message.interactive?.list_reply?.title ??
          message.button?.text ??
          '';

        // Claim the inbound message atomically. Meta retries webhooks (and can
        // deliver the same event concurrently), so a unique (tenant, message
        // id) index plus ON CONFLICT DO NOTHING is what prevents duplicated
        // replies and duplicated purchases. A select-then-insert is racy.
        const [claimed] = await db
          .insert(whatsappMessages)
          .values({
            tenantId: tenant.id,
            waId,
            direction: 'INBOUND',
            body: text || `[${message.type ?? 'unknown'}]`,
            status: 'RECEIVED',
            messageId: externalMessageId,
            payloadJson: message as unknown as Record<string, unknown>,
          })
          .onConflictDoNothing()
          .returning({ id: whatsappMessages.id });
        if (!claimed) continue;

        if (!text) {
          await reply(tenant, waId, 'I can only understand text messages right now. Type *MENU* to continue.');
          continue;
        }

        const sent = await processInboundMessage({ tenant, waId, text, messageId: externalMessageId ?? undefined });
        replies.push(...sent);
        processed += 1;
      }
    }
  }

  return { processed, tenantId, replies };
}

/** Admin-only simulator used by the dashboard and automated demos. */
export async function simulateInbound(input: {
  tenant: Tenant;
  phone: string;
  text: string;
}): Promise<{ replies: string[]; waId: string }> {
  const waId = toWhatsappId(input.phone);
  await withTransaction(async (tx) =>
    tx.insert(whatsappMessages).values({
      tenantId: input.tenant.id,
      waId,
      direction: 'INBOUND',
      body: input.text,
      status: 'RECEIVED',
      messageId: `sim-${crypto.randomUUID()}`,
      payloadJson: { simulated: true },
    }),
  );
  const replies = await processInboundMessage({
    tenant: input.tenant,
    waId,
    text: input.text,
    messageId: `sim-${crypto.randomUUID()}`,
  });
  return { replies, waId };
}

export async function recentWhatsappMessages(tenantId: string, limit = 50) {
  return db
    .select()
    .from(whatsappMessages)
    .where(eq(whatsappMessages.tenantId, tenantId))
    .orderBy(desc(whatsappMessages.createdAt))
    .limit(limit);
}
