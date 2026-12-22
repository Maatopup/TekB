import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  commissions,
  kycSubmissions,
  notifications,
  pinItems,
  pinProducts,
  plans,
  providers,
  referrals,
  tenants,
  transactions,
  users,
  wallets,
  whatsappMessages,
  whatsappSessions,
  type TenantSettings,
} from '@/db/schema';
import { getWalletForUser } from './wallet';
import { getReservedAccount } from './payvessel';
import { referralSummary } from './referrals';

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfMonth(): Date {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

export interface SeriesPoint {
  date: string;
  volume: number;
  count: number;
  profit: number;
}

async function dailySeries(tenantId: string, days: number): Promise<SeriesPoint[]> {
  const since = new Date(Date.now() - (days - 1) * 86_400_000);
  since.setHours(0, 0, 0, 0);
  const rows = await db
    .select({
      date: sql<string>`strftime('%Y-%m-%d', ${transactions.createdAt} / 1000, 'unixepoch')`,
      volume: sql<number>`coalesce(sum(case when ${transactions.status} = 'SUCCESS' then ${transactions.amount} else 0 end), 0)`,
      count: sql<number>`count(*)`,
      profit: sql<number>`coalesce(sum(case when ${transactions.status} = 'SUCCESS' then ${transactions.profit} else 0 end), 0)`,
    })
    .from(transactions)
    .where(and(eq(transactions.tenantId, tenantId), gte(transactions.createdAt, since)))
    .groupBy(sql`strftime('%Y-%m-%d', ${transactions.createdAt} / 1000, 'unixepoch')`);

  const map = new Map(rows.map((r) => [r.date, r]));
  const series: SeriesPoint[] = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(since.getTime() + i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const row = map.get(key);
    series.push({
      date: key,
      volume: Number(row?.volume ?? 0),
      count: Number(row?.count ?? 0),
      profit: Number(row?.profit ?? 0),
    });
  }
  return series;
}

export async function userOverview(tenantId: string, userId: string) {
  const wallet = await getWalletForUser(tenantId, userId);
  const account = await getReservedAccount(userId);

  const recent = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.tenantId, tenantId), eq(transactions.userId, userId)))
    .orderBy(desc(transactions.createdAt))
    .limit(6);

  const [counts] = await db
    .select({
      total: sql<number>`count(*)`,
      success: sql<number>`sum(case when ${transactions.status} = 'SUCCESS' then 1 else 0 end)`,
      pending: sql<number>`sum(case when ${transactions.status} in ('PENDING','PROCESSING') then 1 else 0 end)`,
      spent: sql<number>`coalesce(sum(case when ${transactions.status} = 'SUCCESS' then ${transactions.amount} else 0 end), 0)`,
    })
    .from(transactions)
    .where(and(eq(transactions.tenantId, tenantId), eq(transactions.userId, userId)));

  const series = await dailySeries(tenantId, 7);
  const [unread] = await db
    .select({ count: sql<number>`count(*)` })
    .from(notifications)
    .where(
      and(
        eq(notifications.tenantId, tenantId),
        eq(notifications.userId, userId),
        eq(notifications.channel, 'IN_APP'),
        isNull(notifications.readAt),
      ),
    );

  const refSummary = await referralSummary(tenantId, userId);

  return {
    wallet,
    reservedAccount: account,
    recent,
    counts: {
      total: Number(counts?.total ?? 0),
      success: Number(counts?.success ?? 0),
      pending: Number(counts?.pending ?? 0),
      spent: Number(counts?.spent ?? 0),
      saved: Number(counts?.spent ?? 0),
    },
    series,
    unread: Number(unread?.count ?? 0),
    referrals: refSummary,
  };
}

export async function adminOverview(tenantId: string) {
  const today = startOfToday();
  const month = startOfMonth();

  const [todayStats] = await db
    .select({
      count: sql<number>`count(*)`,
      volume: sql<number>`coalesce(sum(case when ${transactions.status} = 'SUCCESS' then ${transactions.amount} else 0 end), 0)`,
      profit: sql<number>`coalesce(sum(case when ${transactions.status} = 'SUCCESS' then ${transactions.profit} else 0 end), 0)`,
      failed: sql<number>`sum(case when ${transactions.status} = 'FAILED' then 1 else 0 end)`,
      processing: sql<number>`sum(case when ${transactions.status} = 'PROCESSING' then 1 else 0 end)`,
    })
    .from(transactions)
    .where(and(eq(transactions.tenantId, tenantId), gte(transactions.createdAt, today)));

  const [monthStats] = await db
    .select({
      volume: sql<number>`coalesce(sum(case when ${transactions.status} = 'SUCCESS' then ${transactions.amount} else 0 end), 0)`,
      profit: sql<number>`coalesce(sum(case when ${transactions.status} = 'SUCCESS' then ${transactions.profit} else 0 end), 0)`,
      count: sql<number>`count(*)`,
      success: sql<number>`sum(case when ${transactions.status} = 'SUCCESS' then 1 else 0 end)`,
    })
    .from(transactions)
    .where(and(eq(transactions.tenantId, tenantId), gte(transactions.createdAt, month)));

  const [userStats] = await db
    .select({
      total: sql<number>`count(*)`,
      active: sql<number>`sum(case when ${users.status} = 'ACTIVE' then 1 else 0 end)`,
      verified: sql<number>`sum(case when ${users.kycStatus} = 'VERIFIED' then 1 else 0 end)`,
      pendingKyc: sql<number>`sum(case when ${users.kycStatus} = 'PENDING' then 1 else 0 end)`,
    })
    .from(users)
    .where(eq(users.tenantId, tenantId));

  const [floatRow] = await db
    .select({ total: sql<number>`coalesce(sum(${wallets.balance}), 0)` })
    .from(wallets)
    .where(eq(wallets.tenantId, tenantId));

  const recent = await db
    .select({
      transaction: transactions,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(transactions)
    .innerJoin(users, eq(users.id, transactions.userId))
    .where(eq(transactions.tenantId, tenantId))
    .orderBy(desc(transactions.createdAt))
    .limit(8);

  const providerRows = await db
    .select()
    .from(providers)
    .where(and(eq(providers.tenantId, tenantId), eq(providers.kind, 'VTU')))
    .orderBy(providers.name);

  const topServices = await db
    .select({
      service: transactions.service,
      count: sql<number>`count(*)`,
      volume: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
    })
    .from(transactions)
    .where(and(eq(transactions.tenantId, tenantId), gte(transactions.createdAt, month)))
    .groupBy(transactions.service)
    .orderBy(desc(sql`count(*)`))
    .limit(6);

  const series = await dailySeries(tenantId, 14);

  const [kycPending] = await db
    .select({ count: sql<number>`count(*)` })
    .from(kycSubmissions)
    .where(and(eq(kycSubmissions.tenantId, tenantId), eq(kycSubmissions.status, 'PENDING')));

  const [commissionTotals] = await db
    .select({
      paid: sql<number>`coalesce(sum(case when ${commissions.status} = 'PAID' then ${commissions.amount} else 0 end), 0)`,
      pending: sql<number>`coalesce(sum(case when ${commissions.status} <> 'PAID' then ${commissions.amount} else 0 end), 0)`,
    })
    .from(commissions)
    .where(eq(commissions.tenantId, tenantId));

  const [referralCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(referrals)
    .where(eq(referrals.tenantId, tenantId));

  const lowStock = await db
    .select({
      id: pinProducts.id,
      name: pinProducts.name,
      threshold: pinProducts.lowStockThreshold,
      available: sql<number>`(select count(*) from pin_items pi where pi.product_id = "pin_products"."id" and pi.status = 'AVAILABLE')`,
    })
    .from(pinProducts)
    .where(and(eq(pinProducts.tenantId, tenantId), eq(pinProducts.isActive, true)));

  const lowStockAlerts = lowStock.filter((p) => Number(p.available) <= p.threshold);

  const [tenantCount] = await db.select({ count: sql<number>`count(*)` }).from(tenants);

  return {
    today: {
      count: Number(todayStats?.count ?? 0),
      volume: Number(todayStats?.volume ?? 0),
      profit: Number(todayStats?.profit ?? 0),
      failed: Number(todayStats?.failed ?? 0),
      processing: Number(todayStats?.processing ?? 0),
    },
    month: {
      volume: Number(monthStats?.volume ?? 0),
      profit: Number(monthStats?.profit ?? 0),
      count: Number(monthStats?.count ?? 0),
      success: Number(monthStats?.success ?? 0),
      successRate:
        Number(monthStats?.count ?? 0) > 0
          ? Math.round((Number(monthStats?.success ?? 0) / Number(monthStats?.count ?? 1)) * 1000) / 10
          : 0,
    },
    users: {
      total: Number(userStats?.total ?? 0),
      active: Number(userStats?.active ?? 0),
      verified: Number(userStats?.verified ?? 0),
      pendingKyc: Number(userStats?.pendingKyc ?? 0),
    },
    walletFloat: Number(floatRow?.total ?? 0),
    recent,
    providers: providerRows,
    topServices,
    series,
    kycPending: Number(kycPending?.count ?? 0),
    commissions: {
      paid: Number(commissionTotals?.paid ?? 0),
      pending: Number(commissionTotals?.pending ?? 0),
    },
    referrals: Number(referralCount?.count ?? 0),
    lowStockAlerts: lowStockAlerts.map((p) => ({ ...p, available: Number(p.available) })),
    tenants: Number(tenantCount?.count ?? 0),
  };
}

export async function platformTenants() {
  const rows = await db
    .select({
      tenant: tenants,
      userCount: sql<number>`(select count(*) from users u where u.tenant_id = "tenants"."id")`,
      txCount: sql<number>`(select count(*) from transactions t where t.tenant_id = "tenants"."id")`,
      volume: sql<number>`(select coalesce(sum(t.amount),0) from transactions t where t.tenant_id = "tenants"."id" and t.status = 'SUCCESS')`,
      walletFloat: sql<number>`(select coalesce(sum(w.balance),0) from wallets w where w.tenant_id = "tenants"."id")`,
    })
    .from(tenants)
    .orderBy(desc(tenants.createdAt));

  return rows.map((row) => ({
    ...row.tenant,
    userCount: Number(row.userCount),
    txCount: Number(row.txCount),
    volume: Number(row.volume),
    walletFloat: Number(row.walletFloat),
  }));
}

export async function catalogueCounts(tenantId: string) {
  const [planCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(plans)
    .where(and(eq(plans.tenantId, tenantId), eq(plans.isActive, true)));
  const [stock] = await db
    .select({ count: sql<number>`count(*)` })
    .from(pinItems)
    .where(and(eq(pinItems.tenantId, tenantId), eq(pinItems.status, 'AVAILABLE')));
  return { plans: Number(planCount?.count ?? 0), pinStock: Number(stock?.count ?? 0) };
}


export async function whatsappOverview(tenantId: string) {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!tenant) return null;

  const [provider] = await db
    .select()
    .from(providers)
    .where(
      and(
        eq(providers.tenantId, tenantId),
        eq(providers.adapterKey, 'whatsapp'),
        eq(providers.kind, 'MESSAGING'),
      ),
    )
    .limit(1);

  const activeSince = new Date(Date.now() - 30 * 60_000);
  const weekSince = new Date(Date.now() - 7 * 86_400_000);

  const [sessions] = await db
    .select({ value: sql<number>`count(*)` })
    .from(whatsappSessions)
    .where(and(eq(whatsappSessions.tenantId, tenantId), gte(whatsappSessions.lastMessageAt, activeSince)));

  const [messages] = await db
    .select({ value: sql<number>`count(*)` })
    .from(whatsappMessages)
    .where(and(eq(whatsappMessages.tenantId, tenantId), gte(whatsappMessages.createdAt, weekSince)));

  const [last] = await db
    .select({ createdAt: whatsappMessages.createdAt })
    .from(whatsappMessages)
    .where(eq(whatsappMessages.tenantId, tenantId))
    .orderBy(desc(whatsappMessages.createdAt))
    .limit(1);

  const settings = (tenant.settingsJson ?? {}) as TenantSettings;

  return {
    enabled: tenant.whatsappEnabled,
    providerStatus: provider?.status ?? null,
    botNumber: tenant.whatsappNumber,
    supportPhone: tenant.supportPhone,
    supportEmail: tenant.supportEmail,
    supportHours: settings.supportHours ?? null,
    activeSessions: Number(sessions?.value ?? 0),
    messages7d: Number(messages?.value ?? 0),
    lastMessageAt: last?.createdAt ?? null,
  };
}
