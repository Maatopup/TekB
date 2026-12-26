import { and, eq } from 'drizzle-orm';
import { withTransaction } from '@/db';
import { tenantAssets, tenants } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { invalidateTenantCache } from '@/lib/tenant';
import { detectImage } from '@/lib/images';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_KIND = 'logo';

function logoUrlFor(tenantId: string) {
  return `/api/branding/logo/${encodeURIComponent(tenantId)}?v=${Date.now()}`;
}

export const POST = withApi(async (request) => {
  const auth = await requirePermission('settings');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, 'Expected a multipart form upload', 'invalid_upload');
  }

  const file = form.get('file');
  if (!file || typeof file === 'string') {
    throw new ApiError(422, 'Choose a logo image to upload', 'missing_file');
  }
  if (file.size === 0) {
    throw new ApiError(422, 'The selected file is empty', 'empty_file');
  }
  if (file.size > MAX_LOGO_BYTES) {
    throw new ApiError(422, 'Logo must be 2 MB or smaller', 'file_too_large');
  }

  const buffer = Buffer.from(new Uint8Array(await file.arrayBuffer()));
  const type = detectImage(buffer);
  if (!type) {
    throw new ApiError(422, 'Logo must be a PNG, JPG or WebP image', 'unsupported_image');
  }

  const dataBase64 = buffer.toString('base64');
  const logoUrl = logoUrlFor(auth.tenant.id);

  await withTransaction(async (tx) => {
    const [tenant] = await tx
      .select({ faviconUrl: tenants.faviconUrl })
      .from(tenants)
      .where(eq(tenants.id, auth.tenant.id))
      .limit(1);
    const syncFavicon =
      !tenant?.faviconUrl || tenant.faviconUrl.startsWith(`/api/branding/logo/${auth.tenant.id}`);

    const [existing] = await tx
      .select({ id: tenantAssets.id })
      .from(tenantAssets)
      .where(and(eq(tenantAssets.tenantId, auth.tenant.id), eq(tenantAssets.kind, LOGO_KIND)))
      .limit(1);

    if (existing) {
      await tx
        .update(tenantAssets)
        .set({
          mimeType: type.mime,
          dataBase64,
          sizeBytes: buffer.length,
          updatedAt: new Date(),
        })
        .where(eq(tenantAssets.id, existing.id));
    } else {
      await tx.insert(tenantAssets).values({
        tenantId: auth.tenant.id,
        kind: LOGO_KIND,
        mimeType: type.mime,
        dataBase64,
        sizeBytes: buffer.length,
      });
    }

    await tx
      .update(tenants)
      .set({
        logoUrl,
        ...(syncFavicon ? { faviconUrl: logoUrl } : {}),
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, auth.tenant.id));
  });

  invalidateTenantCache();
  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.settings.logo_uploaded',
    entity: 'tenant',
    entityId: auth.tenant.id,
    meta: { mime: type.mime, bytes: buffer.length },
    ip: requestIp(request),
  });

  return ok({ logoUrl, mime: type.mime, bytes: buffer.length });
});

export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('settings');

  await withTransaction(async (tx) => {
    const [tenant] = await tx
      .select({ faviconUrl: tenants.faviconUrl })
      .from(tenants)
      .where(eq(tenants.id, auth.tenant.id))
      .limit(1);
    const clearFavicon = tenant?.faviconUrl?.startsWith('/api/branding/logo/') ?? false;

    await tx
      .delete(tenantAssets)
      .where(and(eq(tenantAssets.tenantId, auth.tenant.id), eq(tenantAssets.kind, LOGO_KIND)));
    await tx
      .update(tenants)
      .set({
        logoUrl: null,
        ...(clearFavicon ? { faviconUrl: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, auth.tenant.id));
  });

  invalidateTenantCache();
  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.settings.logo_removed',
    entity: 'tenant',
    entityId: auth.tenant.id,
    ip: requestIp(request),
  });

  return ok({ logoUrl: null });
});
