import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { providers } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, withApi } from '@/lib/api';
import { decryptJson } from '@/lib/crypto';
import { env } from '@/lib/env';
import { tenantPublicUrl } from '@/lib/services/whatsapp';
import { normalizeWhatsappAccessToken } from '@/lib/messaging';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Checks the saved Meta Cloud API credentials against Graph. This validates the
 * access token and phone-number ID without sending a customer message.
 */
export const POST = withApi(async () => {
  const auth = await requirePermission('whatsapp');
  const [provider] = await db
    .select()
    .from(providers)
    .where(
      and(
        eq(providers.tenantId, auth.tenant.id),
        eq(providers.adapterKey, 'whatsapp'),
        eq(providers.kind, 'MESSAGING'),
      ),
    )
    .limit(1);

  if (!provider) {
    throw new ApiError(422, 'Save the WhatsApp Cloud API configuration first', 'whatsapp_not_configured');
  }
  const credentials = decryptJson<{ accessToken?: string }>(provider.credentialsEncrypted, {});
  const config = (provider.configJson ?? {}) as Record<string, unknown>;
  const phoneNumberId = String(config.phoneNumberId ?? '').trim();
  const accessToken = normalizeWhatsappAccessToken(credentials.accessToken);

  if (!phoneNumberId) {
    throw new ApiError(422, 'Add the Meta phone number ID first', 'phone_number_id_required');
  }
  if (!accessToken) {
    throw new ApiError(422, 'Add the Meta access token first', 'access_token_required');
  }

  const url = `${env.whatsapp.graphUrl}/${env.whatsapp.apiVersion}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
      cache: 'no-store',
    });
  } catch (error) {
    throw new ApiError(
      502,
      `Could not reach Meta Graph API: ${(error as Error).message}`,
      'whatsapp_graph_unreachable',
    );
  }

  const payload = (await response.json().catch(() => ({}))) as {
    display_phone_number?: string;
    verified_name?: string;
    quality_rating?: string;
    error?: { message?: string; code?: number; type?: string };
  };

  if (!response.ok || payload.error) {
    throw new ApiError(
      502,
      payload.error?.message
        ? `Meta rejected the credentials: ${payload.error.message}`
        : `Meta returned HTTP ${response.status}`,
      'whatsapp_test_failed',
    );
  }

  return ok({
    connected: true,
    displayPhoneNumber: payload.display_phone_number ?? null,
    verifiedName: payload.verified_name ?? null,
    qualityRating: payload.quality_rating ?? null,
    webhookUrl: `${tenantPublicUrl(auth.tenant)}/api/webhooks/whatsapp`,
  });
});
