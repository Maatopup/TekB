import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { transactions, users } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ok, paginationParams, withApi } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('transactions');
  const { limit, offset, page } = paginationParams(request, 25);
  const url = new URL(request.url);
  const status = url.searchParams.get('status');
  const service = url.searchParams.get('service');
  const q = url.searchParams.get('q')?.trim();

  const conditions = [eq(transactions.tenantId, auth.tenant.id)];
  if (status) conditions.push(eq(transactions.status, status));
  if (service) conditions.push(eq(transactions.service, service));
  if (q) {
    const term = `%${q}%`;
    conditions.push(
      sql`(${transactions.reference} LIKE ${term} OR ${transactions.recipient} LIKE ${term} OR ${users.email} LIKE ${term})`,
    );
  }

  const rows = await db
    .select({
      transaction: transactions,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
    })
    .from(transactions)
    .innerJoin(users, eq(users.id, transactions.userId))
    .where(and(...conditions))
    .orderBy(desc(transactions.createdAt))
    .limit(limit)
    .offset(offset);

  const [count] = await db
    .select({ total: sql<number>`count(*)` })
    .from(transactions)
    .innerJoin(users, eq(users.id, transactions.userId))
    .where(and(...conditions));

  return ok({ transactions: rows, total: Number(count?.total ?? 0), page, limit });
});
