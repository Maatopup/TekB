import { and, asc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { supportContacts } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { supportContactSchema } from '@/lib/validation';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requirePermission('support');
  const contacts = await db
    .select()
    .from(supportContacts)
    .where(eq(supportContacts.tenantId, auth.tenant.id))
    .orderBy(asc(supportContacts.sortOrder));
  return ok({ contacts });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('support');
  const data = await parseJson(request, supportContactSchema);
  const [created] = await withTransaction(async (tx) =>
    tx
      .insert(supportContacts)
      .values({
        tenantId: auth.tenant.id,
        label: data.label,
        department: data.department,
        name: data.name,
        whatsappNumber: data.whatsappNumber.replace(/\D/g, ''),
        phone: data.phone || null,
        email: data.email || null,
        availability: data.availability || null,
        isPrimary: data.isPrimary ?? false,
        isActive: data.isActive ?? true,
      })
      .returning(),
  );
  return ok({ contact: created }, { status: 201 });
});

const updateSchema = supportContactSchema.partial().extend({ id: z.string().min(1) });

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('support');
  const data = await parseJson(request, updateSchema);
  const [existing] = await db
    .select()
    .from(supportContacts)
    .where(and(eq(supportContacts.id, data.id), eq(supportContacts.tenantId, auth.tenant.id)))
    .limit(1);
  if (!existing) throw new ApiError(404, 'Contact not found', 'not_found');

  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(supportContacts)
      .set({
        label: data.label ?? existing.label,
        department: data.department ?? existing.department,
        name: data.name ?? existing.name,
        whatsappNumber: data.whatsappNumber?.replace(/\D/g, '') ?? existing.whatsappNumber,
        phone: data.phone === undefined ? existing.phone : data.phone || null,
        email: data.email === undefined ? existing.email : data.email || null,
        availability: data.availability === undefined ? existing.availability : data.availability || null,
        isPrimary: data.isPrimary ?? existing.isPrimary,
        isActive: data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(supportContacts.id, data.id))
      .returning(),
  );
  return ok({ contact: updated });
});

export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('support');
  const id = new URL(request.url).searchParams.get('id');
  if (!id) throw new ApiError(422, 'Missing id', 'id_required');
  await withTransaction(async (tx) =>
    tx
      .update(supportContacts)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(supportContacts.id, id), eq(supportContacts.tenantId, auth.tenant.id))),
  );
  return ok({ archived: true });
});
