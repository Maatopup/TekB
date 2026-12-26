import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { storefrontItems, tenantAssets } from '@/db/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Serves admin-uploaded storefront product images. The image URL carries a
 * version query, so the bytes themselves can be cached immutably.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ itemId: string }> },
) {
  const { itemId } = await context.params;
  const id = decodeURIComponent(itemId);

  const [item] = await db
    .select({ tenantId: storefrontItems.tenantId })
    .from(storefrontItems)
    .where(eq(storefrontItems.id, id))
    .limit(1);
  if (!item) return new Response('Not found', { status: 404 });

  const [asset] = await db
    .select({ mimeType: tenantAssets.mimeType, dataBase64: tenantAssets.dataBase64 })
    .from(tenantAssets)
    .where(
      and(
        eq(tenantAssets.tenantId, item.tenantId),
        eq(tenantAssets.kind, `storefront:${id}`),
      ),
    )
    .limit(1);
  if (!asset) return new Response('Not found', { status: 404 });

  const bytes = Uint8Array.from(Buffer.from(asset.dataBase64, 'base64'));
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': asset.mimeType,
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
