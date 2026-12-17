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
  return { provider, credentials };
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
  const enabled =
    config?.provider.status === 'ACTIVE' &&
    !!creds?.accessToken &&
    !!creds?.phoneNumberId;

  if (!enabled) return { ok: true, simulated: true, messageId: `sim-${crypto.randomUUID()}` };

  const url = `${env.whatsapp.graphUrl}/${env.whatsapp.apiVersion}/${creds.phoneNumberId}/messages`;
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
