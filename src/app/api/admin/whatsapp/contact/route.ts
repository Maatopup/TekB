import { eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { tenants, type TenantSettings } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { whatsappContactSchema } from '@/lib/validation';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('whatsapp');
  const body = await parseJson(request, whatsappContactSchema);

  const [fresh] = await db.select().from(tenants).where(eq(tenants.id, auth.tenant.id)).limit(1);
  if (!fresh) return ok({ updated: false });

  const settings = { ...((fresh.settingsJson ?? {}) as TenantSettings) };
  if (body.supportHours !== undefined) {
    if (body.supportHours.trim()) settings.supportHours = body.supportHours.trim();
    else delete settings.supportHours;
  }

  const whatsappNumber = body.whatsappNumber === undefined
    ? fresh.whatsappNumber
    : body.whatsappNumber.replace(/\D/g, '') || null;
  const supportPhone = body.supportPhone === undefined
    ? fresh.supportPhone
    : body.supportPhone.trim() || null;
  const supportEmail = body.supportEmail === undefined
    ? fresh.supportEmail
    : body.supportEmail.trim() || null;

  await withTransaction(async (tx) =>
    tx
      .update(tenants)
      .set({
        whatsappNumber,
        supportPhone,
        supportEmail,
        settingsJson: settings,
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, auth.tenant.id)),
  );

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.whatsapp.contact_updated',
    entity: 'tenant',
    entityId: auth.tenant.id,
    meta: { whatsappNumber, supportPhone, supportEmail },
    ip: requestIp(request),
  });

  const { invalidateTenantCache } = await import('@/lib/tenant');
  invalidateTenantCache();

  return ok({
    contact: {
      whatsappNumber: whatsappNumber ?? '',
      supportPhone: supportPhone ?? '',
      supportEmail: supportEmail ?? '',
      supportHours: settings.supportHours ?? '',
    },
  });
});
