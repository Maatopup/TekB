import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { tenantAssets } from '@/db/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Serves the tenant logo uploaded through the admin branding settings.
 * The URL includes a version query string, so the response can be cached
 * aggressively by browsers while a new upload immediately busts the cache.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  const { tenantId } = await context.params;
  const [asset] = await db
    .select({
      mimeType: tenantAssets.mimeType,
      dataBase64: tenantAssets.dataBase64,
    })
    .from(tenantAssets)
    .where(and(eq(tenantAssets.tenantId, decodeURIComponent(tenantId)), eq(tenantAssets.kind, 'logo')))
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
