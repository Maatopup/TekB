import { and, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { users, wallets, walletLedger } from '@/db/schema';
import { hashPassword, requirePermission } from '@/lib/auth';
import { hasPermission } from '@/lib/permissions';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { adminAdjustWallet } from '@/lib/services/wallet';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  action: z.enum(['suspend', 'activate', 'credit', 'debit', 'role', 'reset-password', 'verify-kyc', 'verify-email']),
  amountKobo: z.coerce.number().int().min(1).max(100_000_000_00).optional(),
  reason: z.string().trim().max(200).optional(),
  role: z.enum(['ADMIN', 'STAFF', 'USER']).optional(),
  password: z.string().min(8).max(128).optional(),
});

export const GET = withApi(async (_request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('customers');
  const { id } = await context.params;
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.tenantId, auth.tenant.id)))
    .limit(1);
  if (!user) throw new ApiError(404, 'User not found', 'not_found');
  const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, id)).limit(1);
  const ledger = await db
    .select()
    .from(walletLedger)
    .where(eq(walletLedger.userId, id))
    .orderBy(walletLedger.createdAt)
    .limit(20);
  return ok({ user: { ...user, passwordHash: undefined, transactionPinHash: undefined }, wallet, ledger });
});

export const PATCH = withApi(async (request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('customers');
  const { id } = await context.params;
  const body = await parseJson(request, schema);

  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.tenantId, auth.tenant.id)))
    .limit(1);
  if (!target) throw new ApiError(404, 'User not found', 'not_found');

  if (target.role === 'SUPER_ADMIN' && auth.user.role !== 'SUPER_ADMIN') {
    throw new ApiError(403, 'Only a platform administrator can manage this account', 'forbidden');
  }
  if (body.action === 'credit' || body.action === 'debit') {
    if (auth.user.role !== 'ADMIN' && auth.user.role !== 'SUPER_ADMIN') {
      throw new ApiError(403, 'Only an administrator can adjust wallet balances', 'forbidden');
    }
    if (!body.amountKobo) throw new ApiError(422, 'Enter an amount', 'amount_required');
    await adminAdjustWallet({
      tenantId: auth.tenant.id,
      userId: id,
      amountKobo: body.amountKobo,
      direction: body.action === 'credit' ? 'CREDIT' : 'DEBIT',
      reason: body.reason ?? `Manual ${body.action} by ${auth.user.email}`,
      actorId: auth.user.id,
    });
  } else if (body.action === 'suspend' || body.action === 'activate') {
    await withTransaction(async (tx) =>
      tx
        .update(users)
        .set({ status: body.action === 'suspend' ? 'SUSPENDED' : 'ACTIVE', updatedAt: new Date() })
        .where(eq(users.id, id)),
    );
  } else if (body.action === 'role') {
    if (auth.user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only platform admins can change roles', 'forbidden');
    if (!body.role) throw new ApiError(422, 'Choose a role', 'role_required');
    await withTransaction(async (tx) => tx.update(users).set({ role: body.role! }).where(eq(users.id, id)));
  } else if (body.action === 'reset-password') {
    if (!body.password) throw new ApiError(422, 'Enter a new password', 'password_required');
    const hash = await hashPassword(body.password);
    await withTransaction(async (tx) => tx.update(users).set({ passwordHash: hash }).where(eq(users.id, id)));
  } else if (body.action === 'verify-email') {
    await withTransaction(async (tx) =>
      tx
        .update(users)
        .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, id)),
    );
  } else if (body.action === 'verify-kyc') {
    if (!hasPermission(auth.user, 'kyc')) {
      throw new ApiError(403, 'KYC permission is required to verify a customer', 'forbidden');
    }
    await withTransaction(async (tx) =>
      tx
        .update(users)
        .set({ kycStatus: 'VERIFIED', kycLevel: 1, updatedAt: new Date() })
        .where(eq(users.id, id)),
    );
  }

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: `admin.user.${body.action}`,
    entity: 'user',
    entityId: id,
    meta: { amountKobo: body.amountKobo, reason: body.reason, role: body.role },
    ip: requestIp(request),
  });

  return ok({ updated: true });
});
