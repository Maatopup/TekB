import { eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { supportContacts, tenants } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { tenantSettingsSchema } from '@/lib/validation';
import { writeAudit } from '@/lib/audit';
import { invalidateTenantCache } from '@/lib/tenant';
import { renameBrandInSettings, renameBrandText } from '@/lib/branding';
import { publicTenant } from '@/lib/serializers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requirePermission('settings');
  return ok({ tenant: publicTenant(auth.tenant), settings: auth.tenant.settingsJson ?? {} });
});

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('settings');
  const body = await parseJson(request, tenantSettingsSchema);

  const [fresh] = await db.select().from(tenants).where(eq(tenants.id, auth.tenant.id)).limit(1);
  if (!fresh) return ok({ updated: false });

  const nextName = body.name ?? fresh.name;
  const nameChanged = nextName !== fresh.name;
  const mergedSettings = body.settings
    ? { ...(fresh.settingsJson ?? {}), ...body.settings }
    : fresh.settingsJson;
  const renamedSettings = nameChanged
    ? renameBrandInSettings(mergedSettings, fresh.name, nextName)
    : mergedSettings;
  const nextTagline = body.tagline ?? fresh.tagline;
  const nextDescription = body.description ?? fresh.description;
  const nextLegalName = body.legalName === '' ? null : body.legalName ?? fresh.legalName;

  const [updated] = await withTransaction(async (tx) => {
    if (nameChanged) {
      // Support contacts are often labelled with the brand ("TekB Support
      // Desk"), so carry the rename through to them as well.
      const contacts = await tx
        .select({ id: supportContacts.id, label: supportContacts.label, name: supportContacts.name })
        .from(supportContacts)
        .where(eq(supportContacts.tenantId, auth.tenant.id));
      for (const contact of contacts) {
        const label = renameBrandText(contact.label, fresh.name, nextName) ?? contact.label;
        const contactName = renameBrandText(contact.name, fresh.name, nextName) ?? contact.name;
        if (label !== contact.label || contactName !== contact.name) {
          await tx
            .update(supportContacts)
            .set({ label, name: contactName, updatedAt: new Date() })
            .where(eq(supportContacts.id, contact.id));
        }
      }
    }

    return tx
      .update(tenants)
      .set({
        name: nextName,
        tagline: nameChanged ? renameBrandText(nextTagline, fresh.name, nextName) : nextTagline,
        description: nameChanged ? renameBrandText(nextDescription, fresh.name, nextName) : nextDescription,
        legalName: nameChanged ? renameBrandText(nextLegalName, fresh.name, nextName) : nextLegalName,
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
        settingsJson: renamedSettings,
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, auth.tenant.id))
      .returning();
  });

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
