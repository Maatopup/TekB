import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { supportContacts } from '@/db/schema';
import { getTenantOrThrow } from '@/lib/tenant';
import { ok, withApi } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const tenant = await getTenantOrThrow();
  const contacts = await db
    .select({
      id: supportContacts.id,
      label: supportContacts.label,
      department: supportContacts.department,
      name: supportContacts.name,
      whatsappNumber: supportContacts.whatsappNumber,
      phone: supportContacts.phone,
      email: supportContacts.email,
      availability: supportContacts.availability,
      isPrimary: supportContacts.isPrimary,
    })
    .from(supportContacts)
    .where(and(eq(supportContacts.tenantId, tenant.id), eq(supportContacts.isActive, true)))
    .orderBy(supportContacts.sortOrder);
  return ok({ contacts, whatsappBotNumber: tenant.whatsappNumber, supportEmail: tenant.supportEmail });
});
