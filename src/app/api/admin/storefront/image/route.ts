import { and, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { storefrontItems, tenantAssets } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { detectImage, PRODUCT_IMAGE_MAX_BYTES } from '@/lib/images';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function assetKind(itemId: string) {
  return `storefront:${itemId}`;
}

function imageUrlFor(itemId: string) {
  return `/api/storefront/images/${encodeURIComponent(itemId)}?v=${Date.now()}`;
}

async function ownedItem(tenantId: string, itemId: string) {
  const [item] = await db
    .select({ id: storefrontItems.id })
    .from(storefrontItems)
    .where(and(eq(storefrontItems.id, itemId), eq(storefrontItems.tenantId, tenantId)))
    .limit(1);
  return item ?? null;
}

/** Upload or replace the image for one storefront product. */
export const POST = withApi(async (request) => {
  const auth = await requirePermission('storefront');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, 'Expected a multipart form upload', 'invalid_upload');
  }

  const itemId = String(form.get('id') ?? '').trim();
  if (!itemId) throw new ApiError(422, 'Missing product id', 'id_required');
  if (!(await ownedItem(auth.tenant.id, itemId))) {
    throw new ApiError(404, 'Storefront item not found', 'not_found');
  }

  const file = form.get('file');
  if (!file || typeof file === 'string') {
    throw new ApiError(422, 'Choose a product image to upload', 'missing_file');
  }
  if (file.size === 0) {
    throw new ApiError(422, 'The selected image is empty', 'empty_file');
  }
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
    throw new ApiError(422, 'Product image must be 4 MB or smaller', 'file_too_large');
  }

  const buffer = Buffer.from(new Uint8Array(await file.arrayBuffer()));
  const type = detectImage(buffer);
  if (!type) {
    throw new ApiError(422, 'Product image must be a PNG, JPG or WebP image', 'unsupported_image');
  }

  const dataBase64 = buffer.toString('base64');
  const imageUrl = imageUrlFor(itemId);
  const kind = assetKind(itemId);

  await withTransaction(async (tx) => {
    await tx
      .insert(tenantAssets)
      .values({
        tenantId: auth.tenant.id,
        kind,
        mimeType: type.mime,
        dataBase64,
        sizeBytes: buffer.length,
      })
      .onConflictDoUpdate({
        target: [tenantAssets.tenantId, tenantAssets.kind],
        set: {
          mimeType: type.mime,
          dataBase64,
          sizeBytes: buffer.length,
          updatedAt: new Date(),
        },
      });

    await tx
      .update(storefrontItems)
      .set({ imageUrl, updatedAt: new Date() })
      .where(and(eq(storefrontItems.id, itemId), eq(storefrontItems.tenantId, auth.tenant.id)));
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.storefront.image_uploaded',
    entity: 'storefront_item',
    entityId: itemId,
    meta: { mime: type.mime, bytes: buffer.length },
    ip: requestIp(request),
  });

  return ok({ imageUrl, mime: type.mime, bytes: buffer.length, extension: type.extension });
});

/** Remove a product image and its stored bytes. */
export const DELETE = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const itemId = new URL(request.url).searchParams.get('id')?.trim();
  if (!itemId) throw new ApiError(422, 'Missing product id', 'id_required');
  if (!(await ownedItem(auth.tenant.id, itemId))) {
    throw new ApiError(404, 'Storefront item not found', 'not_found');
  }

  await withTransaction(async (tx) => {
    await tx
      .delete(tenantAssets)
      .where(and(eq(tenantAssets.tenantId, auth.tenant.id), eq(tenantAssets.kind, assetKind(itemId))));
    await tx
      .update(storefrontItems)
      .set({ imageUrl: null, updatedAt: new Date() })
      .where(and(eq(storefrontItems.id, itemId), eq(storefrontItems.tenantId, auth.tenant.id)));
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.storefront.image_removed',
    entity: 'storefront_item',
    entityId: itemId,
    ip: requestIp(request),
  });

  return ok({ imageUrl: null });
});
