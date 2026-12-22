import { and, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providers, webhookEvents } from '@/db/schema';
import { getTenantOrThrow } from '@/lib/tenant';
import { decryptJson, verifyHmac, generateReference } from '@/lib/crypto';
import { applyProviderStatusUpdate, extractReference, parseProviderStatus } from '@/lib/services/reconcile';
import type { Tenant } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Generic VTU provider callback. Configure the provider's callback URL as:
 *   {APP_URL}/api/webhooks/providers/{providerSlug}?tenant={tenantSlug}
 */
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const rawBody = await request.text();
  const payload = (() => {
    try {
      return JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return null;
    }
  })();
  if (!payload) return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });

  let tenant: Tenant;
  try {
    tenant = await getTenantOrThrow();
  } catch {
    return Response.json({ ok: false, error: 'Unknown tenant' }, { status: 404 });
  }

  const [provider] = await db
    .select()
    .from(providers)
    .where(and(eq(providers.tenantId, tenant.id), eq(providers.slug, slug)))
    .limit(1);
  if (!provider) return Response.json({ ok: false, error: 'Unknown provider' }, { status: 404 });

  const creds = decryptJson<Record<string, string>>(provider.credentialsEncrypted, {});
  const config = (provider.configJson ?? {}) as Record<string, unknown>;
  const secret = creds.webhookSecret ?? (config.webhookSecret as string) ?? '';
  const signature =
    request.headers.get('x-signature') ??
    request.headers.get('x-webhook-signature') ??
    request.headers.get('x-provider-signature');

  if (secret) {
    const valid = verifyHmac(rawBody, signature, [secret]);
    if (!valid) {
      await withTransaction(async (tx) =>
        tx
          .insert(webhookEvents)
          .values({
            tenantId: tenant.id,
            provider: provider.adapterKey.toUpperCase(),
            eventType: 'transaction.callback',
            externalId: `invalid-${generateReference('SIG')}`,
            signatureValid: false,
            payloadJson: payload,
            status: 'FAILED',
            error: 'Invalid signature',
          })
          .onConflictDoNothing(),
      );
      return Response.json({ ok: false, error: 'Invalid signature' }, { status: 401 });
    }
  }

  const reference =
    extractReference(payload, 'reference', 'data.reference', 'transactionReference', 'trxid', 'orderId') ??
    new URL(request.url).searchParams.get('reference');
  const rawStatus =
    String(
      payload.status ??
        (payload.data as Record<string, unknown> | undefined)?.status ??
        payload.event ??
        '',
    ) || '';

  if (!reference) {
    return Response.json({ ok: false, error: 'Missing reference' }, { status: 422 });
  }

  const status = parseProviderStatus(rawStatus);
  const message = String(payload.message ?? (payload.data as Record<string, unknown> | undefined)?.message ?? '');
  const token = payload.token as string | undefined;
  const units = payload.units as string | undefined;

  const result = await applyProviderStatusUpdate({
    reference,
    status,
    message,
    token,
    units,
    providerRef: payload.providerRef as string | undefined,
  });

  await withTransaction(async (tx) =>
    tx
      .insert(webhookEvents)
      .values({
        tenantId: tenant.id,
        provider: provider.adapterKey.toUpperCase(),
        eventType: 'transaction.callback',
        externalId: `${provider.id}-${reference}-${rawStatus}-${Date.now()}`,
        signatureValid: Boolean(secret),
        payloadJson: payload,
        status: result.found ? 'PROCESSED' : 'IGNORED',
        error: result.found ? null : 'Reference not found',
        attempts: 1,
        processedAt: new Date(),
      })
      .onConflictDoNothing(),
  );

  return Response.json({ ok: true, ...result });
}
