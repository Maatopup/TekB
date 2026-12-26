import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { transactions, users, wallets } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ok, paginationParams, withApi } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('customers');
  const { limit, offset, page } = paginationParams(request, 25);
  const url = new URL(request.url);
  const q = url.searchParams.get('q')?.trim();
  const status = url.searchParams.get('status');
  const kyc = url.searchParams.get('kyc');

  const conditions = [eq(users.tenantId, auth.tenant.id)];
  if (status) conditions.push(eq(users.status, status));
  if (kyc) conditions.push(eq(users.kycStatus, kyc));
  if (q) {
    const term = `%${q}%`;
    conditions.push(
      sql`(${users.email} LIKE ${term} OR ${users.phone} LIKE ${term} OR ${users.firstName} LIKE ${term} OR ${users.lastName} LIKE ${term})`,
    );
  }

  const rows = await db
    .select({
      user: users,
      balance: sql<number>`coalesce(${wallets.balance}, 0)`,
      txCount: sql<number>`(select count(*) from transactions t where t.user_id = "users"."id")`,
      spent: sql<number>`(select coalesce(sum(t.amount),0) from transactions t where t.user_id = "users"."id" and t.status = 'SUCCESS')`,
    })
    .from(users)
    .leftJoin(wallets, eq(wallets.userId, users.id))
    .where(and(...conditions))
    .orderBy(desc(users.createdAt))
    .limit(limit)
    .offset(offset);

  const [count] = await db
    .select({ total: sql<number>`count(*)` })
    .from(users)
    .where(and(...conditions));

  const mapped = rows.map(({ user, balance, txCount, spent }) => ({
    id: user.id,
    email: user.email,
    phone: user.phone,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    status: user.status,
    kycStatus: user.kycStatus,
    emailVerifiedAt: user.emailVerifiedAt,
    referralCode: user.referralCode,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    balance: Number(balance),
    txCount: Number(txCount),
    spent: Number(spent),
  }));

  void transactions;
  return ok({ users: mapped, total: Number(count?.total ?? 0), page, limit });
});
