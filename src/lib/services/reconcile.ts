import { and, asc, inArray, lt, eq } from 'drizzle-orm';
import { db } from '@/db';
import { providers, tenants, transactions, users } from '@/db/schema';
import { decryptJson } from '@/lib/crypto';
import { getPath, interpretProviderResponse } from '@/lib/providers/base';
import { requestWithProviderAuth } from '@/lib/providers/session-auth';
import { mockPendingHasSettled } from '@/lib/providers/mock';
import type { ProviderResult, Tenant, User } from '@/lib/types';
import type { ServiceType } from '@/lib/constants';
import { completeFromReconciliation, finalizeFailure } from './purchase';
import { releaseHeldCommissions } from './referrals';

const REFUND_AFTER_MINUTES = Number(process.env.RECONCILE_REFUND_MINUTES ?? 20);
const MIN_AGE_SECONDS = 45;

export interface ReconcileSummary {
  checked: number;
  settled: number;
  failed: number;
  refunded: number;
  skipped: number;
  errors: number;
}

async function queryProviderStatus(input: {
  tenant: Tenant;
  transaction: typeof transactions.$inferSelect;
  provider: typeof providers.$inferSelect;
}): Promise<ProviderResult | null> {
  const { provider, transaction } = input;

  if (provider.adapterKey === 'mock') {
    const settled = mockPendingHasSettled(transaction.createdAt);
    if (!settled) {
      return {
        outcome: 'PENDING',
        message: 'Sandbox waiting for settlement',
        definitive: true,
      };
    }
    const success: ProviderResult = {
      outcome: 'SUCCESS',
      message: 'Sandbox settlement confirmed',
      providerRef: transaction.providerRef ?? `SIM-${transaction.reference.slice(-8)}`,
      definitive: true,
      token: transaction.service === 'ELECTRICITY' ? `TOKEN-${transaction.reference.slice(-12)}` : undefined,
      units: transaction.service === 'ELECTRICITY' ? '42.0' : undefined,
    };
    return success;
  }

  const config = (provider.configJson ?? {}) as Record<string, unknown>;
  const statusPath = (config.statusEndpoint as string) ?? '';
  if (!statusPath) return null;

  const credentials = decryptJson<Record<string, string>>(provider.credentialsEncrypted, {});
  const base = (provider.baseUrl ?? '').replace(/\/$/, '');
  const path = statusPath
    .replace('{reference}', encodeURIComponent(transaction.providerRef ?? transaction.reference))
    .replace('{providerRef}', encodeURIComponent(transaction.providerRef ?? ''))
    .replace('{trxId}', encodeURIComponent(transaction.providerRef ?? ''));
  const url = /^https?:\/\//i.test(path) ? path : `${base}${path.startsWith('/') ? '' : '/'}${path}`;

  const statusMethod = String(config.statusMethod ?? 'GET').toUpperCase();
  const auth = await requestWithProviderAuth(provider, credentials, config, {
    url,
    method: statusMethod === 'POST' ? 'POST' : 'GET',
    body: {
      reference: transaction.providerRef ?? transaction.reference,
      ref: transaction.providerRef ?? transaction.reference,
    },
    timeoutMs: 10_000,
  });
  if (!auth.response || auth.response.error) return null;
  const response = auth.response;
  return interpretProviderResponse(response.payload, {
    mappings: (config.mappings as never) ?? undefined,
    httpStatus: response.status,
    latencyMs: response.latencyMs,
  });
}

/**
 * Background reconciliation. Protects customers from being charged when a
 * provider's response is lost or slow by re-querying status and refunding
 * automatically after the configured window.
 */
export async function reconcileTransactions(tenantId?: string): Promise<ReconcileSummary> {
  const summary: ReconcileSummary = { checked: 0, settled: 0, failed: 0, refunded: 0, skipped: 0, errors: 0 };
  const cutoff = new Date(Date.now() - MIN_AGE_SECONDS * 1000);

  const pending = await db
    .select({ transaction: transactions, tenant: tenants, user: users })
    .from(transactions)
    .innerJoin(tenants, eq(tenants.id, transactions.tenantId))
    .innerJoin(users, eq(users.id, transactions.userId))
    .where(
      and(
        inArray(transactions.status, ['PROCESSING', 'PENDING']),
        lt(transactions.createdAt, cutoff),
        tenantId ? eq(transactions.tenantId, tenantId) : undefined,
      ),
    )
    .orderBy(asc(transactions.createdAt))
    .limit(60);

  for (const row of pending) {
    summary.checked += 1;
    const txn = row.transaction;
    const ageMinutes = (Date.now() - txn.createdAt.getTime()) / 60_000;

    try {
      if (!txn.providerId) {
        if (ageMinutes > 5) {
          await finalizeFailure(row.tenant, row.user, txn.id, 'Transaction could not be routed to a provider', true);
          summary.refunded += 1;
        } else {
          summary.skipped += 1;
        }
        continue;
      }

      const [provider] = await db
        .select()
        .from(providers)
        .where(eq(providers.id, txn.providerId))
        .limit(1);

      if (!provider) {
        if (ageMinutes > 5) {
          await finalizeFailure(row.tenant, row.user, txn.id, 'Provider no longer exists', true);
          summary.refunded += 1;
        }
        continue;
      }

      const result = await queryProviderStatus({ tenant: row.tenant, transaction: txn, provider });
      if (!result) {
        if (ageMinutes > REFUND_AFTER_MINUTES) {
          await finalizeFailure(
            row.tenant,
            row.user,
            txn.id,
            'Provider did not confirm the transaction in time. Your wallet was refunded.',
            true,
          );
          summary.refunded += 1;
        } else {
          summary.skipped += 1;
        }
        continue;
      }

      if (result.outcome === 'SUCCESS') {
        const changed = await completeFromReconciliation({
          tenant: row.tenant,
          user: row.user,
          transaction: txn,
          result,
          providerName: provider.name,
        });
        if (changed) summary.settled += 1;
        else summary.skipped += 1;
      } else if (result.outcome === 'FAILED' && result.definitive) {
        await finalizeFailure(row.tenant, row.user, txn.id, result.message ?? 'Provider declined the transaction', false);
        summary.failed += 1;
      } else if (result.outcome === 'PENDING' || result.outcome === 'UNKNOWN') {
        if (ageMinutes > REFUND_AFTER_MINUTES) {
          await finalizeFailure(
            row.tenant,
            row.user,
            txn.id,
            'Transaction was not confirmed within the settlement window. Your wallet was refunded.',
            true,
          );
          summary.refunded += 1;
        } else {
          summary.skipped += 1;
        }
      }
    } catch (error) {
      summary.errors += 1;
      console.error('[reconcile] transaction', txn.reference, (error as Error).message);
    }
  }

  const released = await releaseHeldCommissions(tenantId);
  if (released > 0) console.info(`[reconcile] released ${released} commission(s)`);

  return summary;
}

/** Called by the provider callback webhook when a final status arrives. */
export async function applyProviderStatusUpdate(input: {
  reference: string;
  providerRef?: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  message?: string;
  token?: string;
  units?: string;
}): Promise<{ found: boolean; updated: boolean }> {
  const [txn] = await db
    .select()
    .from(transactions)
    .where(eq(transactions.reference, input.reference))
    .limit(1);
  if (!txn) return { found: false, updated: false };
  if (['SUCCESS', 'FAILED', 'REVERSED'].includes(txn.status)) return { found: true, updated: false };

  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, txn.tenantId)).limit(1);
  const [user] = await db.select().from(users).where(eq(users.id, txn.userId)).limit(1);
  if (!tenant || !user) return { found: true, updated: false };

  if (input.status === 'SUCCESS') {
    const changed = await completeFromReconciliation({
      tenant: tenant as Tenant,
      user: user as User,
      transaction: txn,
      result: {
        outcome: 'SUCCESS',
        message: input.message ?? 'Confirmed by provider callback',
        providerRef: input.providerRef ?? txn.providerRef ?? undefined,
        token: input.token,
        units: input.units,
        definitive: true,
      },
      providerName: 'Webhook',
    });
    return { found: true, updated: changed };
  }

  if (input.status === 'FAILED') {
    await finalizeFailure(tenant, user, txn.id, input.message ?? 'Provider declined the transaction', false);
    return { found: true, updated: true };
  }

  return { found: true, updated: false };
}

export function serviceLabel(service: string): string {
  return service
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function isTerminal(status: string): boolean {
  return ['SUCCESS', 'FAILED', 'REVERSED'].includes(status);
}

export function parseProviderStatus(value: string): 'SUCCESS' | 'FAILED' | 'PENDING' {
  const normalized = value.toUpperCase();
  if (['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'PAID', 'DELIVERED'].includes(normalized)) return 'SUCCESS';
  if (['FAILED', 'FAILURE', 'DECLINED', 'CANCELLED', 'REVERSED'].includes(normalized)) return 'FAILED';
  return 'PENDING';
}

export function extractReference(payload: Record<string, unknown>, ...paths: string[]): string | null {
  for (const path of paths) {
    const value = getPath(payload, path);
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

export type { ServiceType };
