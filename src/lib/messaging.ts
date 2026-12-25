import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { providers } from '@/db/schema';
import { decryptJson } from './crypto';
import { env } from './env';

export interface WhatsappCredentials {
  phoneNumberId?: string;
  businessAccountId?: string;
  accessToken?: string;
  verifyToken?: string;
  appSecret?: string;
}

/**
 * The Phone number ID is non-secret and is saved in provider `configJson`,
 * while older rows may still carry it inside the encrypted credential blob.
 * Always resolve both so sending never looks unconfigured after a save.
 */
export function resolveWhatsappPhoneNumberId(
  config: Record<string, unknown> | null | undefined,
  credentials: WhatsappCredentials | null | undefined,
): string {
  const fromConfig = String(config?.phoneNumberId ?? '').trim();
  if (fromConfig) return fromConfig;
  return String(credentials?.phoneNumberId ?? '').trim();
}

export async function getWhatsappProvider(tenantId: string) {
  const [provider] = await db
    .select()
    .from(providers)
    .where(
      and(
        eq(providers.tenantId, tenantId),
        eq(providers.adapterKey, 'whatsapp'),
        eq(providers.kind, 'MESSAGING'),
      ),
    )
    .limit(1);
  if (!provider) return null;
  const credentials = decryptJson<WhatsappCredentials>(provider.credentialsEncrypted, {});
  // Admin → WhatsApp saves the Phone number ID in `configJson` (it is not a
  // secret), while older rows may have it inside the encrypted credentials.
  // Sending is driven by the provider config, so resolve both before returning.
  const config = (provider.configJson ?? {}) as Record<string, unknown>;
  const phoneNumberId = resolveWhatsappPhoneNumberId(config, credentials);
  return { provider, credentials: { ...credentials, phoneNumberId }, config };
}

/**
 * Sends a WhatsApp text message through Meta's Cloud API.
 * Returns a delivery status used for notification logs. When credentials are
 * absent the message is recorded as SIMULATED so demos and audits still work.
 */
export async function sendWhatsappText(
  tenantId: string,
  to: string,
  body: string,
): Promise<{ ok: boolean; simulated: boolean; messageId?: string; error?: string }> {
  const config = await getWhatsappProvider(tenantId);
  const creds = config?.credentials;

  // No provider (or a deliberately disabled one) is demo mode. An ACTIVE bot
  // with missing credentials is a configuration error and must not pretend the
  // message was delivered.
  if (!config || config.provider.status !== 'ACTIVE') {
    return { ok: true, simulated: true, messageId: `sim-${crypto.randomUUID()}` };
  }
  const phoneNumberId = creds?.phoneNumberId?.trim();
  if (!creds?.accessToken?.trim() || !phoneNumberId) {
    return {
      ok: false,
      simulated: false,
      error:
        'WhatsApp Cloud API is not connected: add the Phone number ID and access token in Admin → WhatsApp bot.',
    };
  }

  const url = `${env.whatsapp.graphUrl}/${env.whatsapp.apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: body.slice(0, 4000) },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };
    if (!response.ok) {
      return { ok: false, simulated: false, error: payload.error?.message ?? `HTTP ${response.status}` };
    }
    return { ok: true, simulated: false, messageId: payload.messages?.[0]?.id };
  } catch (error) {
    return { ok: false, simulated: false, error: (error as Error).message };
  }
}
