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

/**
 * Meta tokens are pasted from the dashboard and are often wrapped in quotes or
 * accidentally prefixed with `Bearer `. Normalise before either a read or send
 * request so the stored value works in both places.
 */
export function normalizeWhatsappAccessToken(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/^["'](.*)["']$/s, '$1')
    .trim();
}

export interface WhatsappSendResult {
  ok: boolean;
  simulated: boolean;
  messageId?: string;
  error?: string;
  errorTitle?: string;
  errorDetail?: string;
  errorHint?: string;
  errorCode?: number;
  errorSubcode?: number;
  errorType?: string;
  traceId?: string;
  httpStatus?: number;
}

/** Turns Meta's terse OAuth errors into an actionable admin instruction. */
export function whatsappErrorHint(error: {
  errorCode?: number;
  errorType?: string;
  error?: string;
  httpStatus?: number;
}): string | undefined {
  const message = error.error ?? '';
  if (error.errorCode === 190 || /authorization error|access token/i.test(message)) {
    return 'The access token is invalid, expired, or lacks WhatsApp messaging permission. Generate a System User token in Meta with whatsapp_business_messaging (and whatsapp_business_management), assign that system user to the WhatsApp Business Account and phone number, then save the new token and send another test.';
  }
  if (error.errorCode === 200 || error.errorCode === 10 || /permission/i.test(message)) {
    return 'The token is valid but is missing a required permission. Add whatsapp_business_messaging to the Meta app/system user token and try again.';
  }
  if (error.errorCode === 131030) {
    return 'This recipient is not on the Meta test-number allow list. Add the number under Meta → WhatsApp → API Setup, or use a live phone number.';
  }
  if (error.errorCode === 131047) {
    return 'The 24-hour customer service window has closed. Send an approved template message instead of free-form text.';
  }
  if (error.errorCode === 133010) {
    return 'The phone number is not registered with WhatsApp Cloud API. Complete Meta phone-number registration first.';
  }
  if (error.httpStatus === 401) {
    return 'Meta rejected the token. Check that the access token belongs to the same Meta app as the Phone number ID.';
  }
  return undefined;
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
): Promise<WhatsappSendResult> {
  const config = await getWhatsappProvider(tenantId);
  const creds = config?.credentials;

  // No provider (or a deliberately disabled one) is demo mode. An ACTIVE bot
  // with missing credentials is a configuration error and must not pretend the
  // message was delivered.
  if (!config || config.provider.status !== 'ACTIVE') {
    return { ok: true, simulated: true, messageId: `sim-${crypto.randomUUID()}` };
  }
  const phoneNumberId = creds?.phoneNumberId?.trim();
  const accessToken = normalizeWhatsappAccessToken(creds?.accessToken);
  if (!accessToken || !phoneNumberId) {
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
        Authorization: `Bearer ${accessToken}`,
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
      error?: {
        message?: string;
        type?: string;
        code?: number;
        error_subcode?: number;
        error_user_title?: string;
        error_user_msg?: string;
        fbtrace_id?: string;
      };
    };
    if (!response.ok) {
      const meta = payload.error;
      return {
        ok: false,
        simulated: false,
        error: meta?.message ?? `HTTP ${response.status}`,
        errorHint: whatsappErrorHint({
          errorCode: meta?.code,
          errorType: meta?.type,
          error: meta?.message,
          httpStatus: response.status,
        }),
        errorTitle: meta?.error_user_title,
        errorDetail: meta?.error_user_msg,
        errorCode: meta?.code,
        errorSubcode: meta?.error_subcode,
        errorType: meta?.type,
        traceId: meta?.fbtrace_id,
        httpStatus: response.status,
      };
    }
    return { ok: true, simulated: false, messageId: payload.messages?.[0]?.id };
  } catch (error) {
    return {
      ok: false,
      simulated: false,
      error: (error as Error).message,
      httpStatus: 0,
    };
  }
}
