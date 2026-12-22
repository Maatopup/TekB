import { desc, eq } from 'drizzle-orm';
import { db, withWrite } from '@/db';
import { auditLogs } from '@/db/schema';

export interface AuditInput {
  tenantId: string;
  actorId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    await withWrite(async (tx) =>
      tx.insert(auditLogs).values({
        tenantId: input.tenantId,
        actorId: input.actorId ?? null,
        action: input.action,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
        metaJson: input.meta ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      }),
    );
  } catch (error) {
    console.error('[audit] failed to persist audit event', (error as Error).message);
  }
}

export async function recentAudit(tenantId: string, limit = 50) {
  return db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.tenantId, tenantId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}
