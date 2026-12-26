import { db, withTransaction } from '@/db';
import { webhookEvents } from '@/db/schema';
import { handlePayVesselWebhook } from '@/lib/services/payvessel';
import { sha256 } from '@/lib/crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * PayVessel payment notification endpoint.
 * Signature: HMAC-SHA512 of the raw request body using the tenant webhook
 * secret, sent in `x-payvessel-signature` (or `payvessel-signature`).
 * Idempotent: duplicate provider references never double-credit a wallet.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const signature =
    request.headers.get('x-payvessel-signature') ??
    request.headers.get('payvessel-signature') ??
    request.headers.get('x-webhook-signature');

  const eventId =
    String(
      payload.eventId ??
        payload.id ??
        (payload.data as Record<string, unknown> | undefined)?.reference ??
        payload.reference ??
        // Stable for duplicate deliveries of the same raw payload.
        sha256(rawBody).slice(0, 32),
    ) || sha256(rawBody).slice(0, 32);

  try {
    const result = await handlePayVesselWebhook({ rawBody, signature, payload });
    await withTransaction(async (tx) =>
      tx
        .insert(webhookEvents)
        .values({
          tenantId: result.tenantId ?? null,
          provider: 'PAYVESSEL',
          eventType: String(payload.event ?? payload.eventType ?? 'payment'),
          externalId: eventId,
          signatureValid: result.signatureValid ?? Boolean(signature),
          payloadJson: payload,
          status: result.handled ? 'PROCESSED' : result.rejected ? 'REJECTED' : 'IGNORED',
          error: result.handled ? null : result.message,
          attempts: 1,
          processedAt: new Date(),
        })
        .onConflictDoNothing(),
    );
    if (result.rejected) {
      return Response.json({ ok: false, ...result }, { status: 401 });
    }
    return Response.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    console.error('[payvessel webhook]', (error as Error).message);
    await withTransaction(async (tx) =>
      tx
        .insert(webhookEvents)
        .values({
          tenantId: null,
          provider: 'PAYVESSEL',
          eventType: 'payment',
          externalId: eventId,
          signatureValid: Boolean(signature),
          payloadJson: payload,
          status: 'FAILED',
          error: (error as Error).message,
          attempts: 1,
        })
        .onConflictDoNothing(),
    ).catch(() => undefined);
    return Response.json({ ok: false }, { status: 500 });
  }
}
