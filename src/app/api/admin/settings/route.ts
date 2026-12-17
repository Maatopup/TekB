import { eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { tenants } from '@/db/schema';
import { requireAdmin } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { tenantSettingsSchema } from '@/lib/validation';
import { writeAudit } from '@/lib/audit';
import { invalidateTenantCache } from '@/lib/tenant';
import { publicTenant } from '@/lib/serializers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requireAdmin();
  return ok({ tenant: publicTenant(auth.tenant), settings: auth.tenant.settingsJson ?? {} });
});

export const PATCH = withApi(async (request) => {
  const auth = await requireAdmin();
  const body = await parseJson(request, tenantSettingsSchema);

  const [fresh] = await db.select().from(tenants).where(eq(tenants.id, auth.tenant.id)).limit(1);
  if (!fresh) return ok({ updated: false });

  const mergedSettings = body.settings
    ? { ...(fresh.settingsJson ?? {}), ...body.settings }
    : fresh.settingsJson;

  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(tenants)
      .set({
        name: body.name ?? fresh.name,
        tagline: body.tagline ?? fresh.tagline,
        description: body.description ?? fresh.description,
        primaryColor: body.primaryColor ?? fresh.primaryColor,
        accentColor: body.accentColor ?? fresh.accentColor,
        logoUrl: body.logoUrl === '' ? null : body.logoUrl ?? fresh.logoUrl,
        supportEmail: body.supportEmail === '' ? null : body.supportEmail ?? fresh.supportEmail,
        supportPhone: body.supportPhone === '' ? null : body.supportPhone ?? fresh.supportPhone,
        whatsappNumber: body.whatsappNumber === '' ? null : body.whatsappNumber ?? fresh.whatsappNumber,
        kycRequiredForFunding: body.kycRequiredForFunding ?? fresh.kycRequiredForFunding,
        storefrontEnabled: body.storefrontEnabled ?? fresh.storefrontEnabled,
        referralEnabled: body.referralEnabled ?? fresh.referralEnabled,
        whatsappEnabled: body.whatsappEnabled ?? fresh.whatsappEnabled,
        maintenanceMode: body.maintenanceMode ?? fresh.maintenanceMode,
        apiMode: body.apiMode ?? fresh.apiMode,
        settingsJson: mergedSettings,
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, auth.tenant.id))
      .returning(),
  );

  invalidateTenantCache();
  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.settings.updated',
    meta: { fields: Object.keys(body) },
    ip: requestIp(request),
  });

  return ok({ tenant: publicTenant(updated), settings: updated.settingsJson ?? {} });
});
