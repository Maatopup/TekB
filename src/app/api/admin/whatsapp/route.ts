import { and, desc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { providers, tenants, whatsappMessages, whatsappSessions, type TenantSettings } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { whatsappConfigSchema } from '@/lib/validation';
import { decryptJson, encryptJson } from '@/lib/crypto';
import { simulateInbound, tenantPublicUrl } from '@/lib/services/whatsapp';
import { writeAudit } from '@/lib/audit';
import { getWalletForUser } from '@/lib/services/wallet';
import { z } from 'zod';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function getOrCreateProvider(tenantId: string) {
  const [existing] = await db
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
  return existing ?? null;
}

export const GET = withApi(async () => {
  const auth = await requirePermission('whatsapp');
  const provider = await getOrCreateProvider(auth.tenant.id);
  const credentials = provider
    ? decryptJson<Record<string, string>>(provider.credentialsEncrypted, {})
    : {};
  const config = (provider?.configJson ?? {}) as Record<string, unknown>;

  const sessions = await db
    .select()
    .from(whatsappSessions)
    .where(eq(whatsappSessions.tenantId, auth.tenant.id))
    .orderBy(desc(whatsappSessions.lastMessageAt))
    .limit(40);

  const messages = await db
    .select()
    .from(whatsappMessages)
    .where(eq(whatsappMessages.tenantId, auth.tenant.id))
    .orderBy(desc(whatsappMessages.createdAt))
    .limit(80);

  const settings = (auth.tenant.settingsJson ?? {}) as TenantSettings;
  const wallet = await getWalletForUser(auth.tenant.id, auth.user.id);

  return ok({
    enabled: auth.tenant.whatsappEnabled,
    contact: {
      whatsappNumber: auth.tenant.whatsappNumber ?? '',
      supportPhone: auth.tenant.supportPhone ?? '',
      supportEmail: auth.tenant.supportEmail ?? '',
      supportHours: settings.supportHours ?? '',
    },
    admin: {
      name: `${auth.user.firstName} ${auth.user.lastName}`.trim(),
      phone: auth.user.phone,
      walletBalance: wallet.balance,
    },
    provider: provider
      ? {
          id: provider.id,
          status: provider.status,
          baseUrl: provider.baseUrl,
          phoneNumberId: config.phoneNumberId ?? '',
          businessAccountId: config.businessAccountId ?? '',
          hasAccessToken: Boolean(credentials.accessToken),
          hasAppSecret: Boolean(credentials.appSecret || env.whatsapp.appSecret),
          verifyToken: credentials.verifyToken || env.whatsapp.verifyToken,
          accessTokenLastFour: credentials.accessToken?.slice(-4) ?? null,
          canSend:
            provider.status === 'ACTIVE' &&
            Boolean(String(config.phoneNumberId ?? '').trim()) &&
            Boolean(credentials.accessToken?.trim()),
          canReceive:
            Boolean(credentials.appSecret?.trim() || env.whatsapp.appSecret) &&
            Boolean(credentials.verifyToken?.trim() || env.whatsapp.verifyToken),
        }
      : null,
    webhookPath: '/api/webhooks/whatsapp',
    publicUrl: tenantPublicUrl(auth.tenant),
    sessions,
    messages,
  });
});

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('whatsapp');
  const body = await parseJson(request, whatsappConfigSchema);
  const provider = await getOrCreateProvider(auth.tenant.id);
  const existingCreds = provider
    ? decryptJson<Record<string, string>>(provider.credentialsEncrypted, {})
    : {};

  const credentials = {
    ...existingCreds,
    ...(body.accessToken ? { accessToken: body.accessToken } : {}),
    ...(body.appSecret ? { appSecret: body.appSecret } : {}),
    ...(body.verifyToken ? { verifyToken: body.verifyToken } : {}),
  };
  const config = {
    ...((provider?.configJson ?? {}) as Record<string, unknown>),
    ...(body.phoneNumberId !== undefined ? { phoneNumberId: body.phoneNumberId } : {}),
    ...(body.businessAccountId !== undefined ? { businessAccountId: body.businessAccountId } : {}),
  };

  if (body.enabled === true) {
    const missing: string[] = [];
    if (!String(config.phoneNumberId ?? '').trim()) missing.push('Phone number ID');
    if (!String(credentials.accessToken ?? '').trim()) missing.push('Access token');
    if (!String(credentials.appSecret ?? '').trim() && !env.whatsapp.appSecret) missing.push('App secret');
    if (missing.length > 0) {
      const list =
        missing.length === 1
          ? missing[0]
          : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
      throw new ApiError(
        422,
        `Add the Meta ${list} before turning the WhatsApp bot on.`,
        'whatsapp_credentials_required',
      );
    }
  }

  await withTransaction(async (tx) => {
    if (provider) {
      await tx
        .update(providers)
        .set({
          status:
            body.enabled === undefined
              ? provider.status
              : body.enabled
                ? 'ACTIVE'
                : 'DISABLED',
          credentialsEncrypted: encryptJson(credentials),
          configJson: config,
          updatedAt: new Date(),
        })
        .where(eq(providers.id, provider.id));
    } else {
      await tx.insert(providers).values({
        tenantId: auth.tenant.id,
        name: 'WhatsApp Cloud API',
        slug: 'whatsapp-cloud',
        adapterKey: 'whatsapp',
        kind: 'MESSAGING',
        status: body.enabled === true ? 'ACTIVE' : 'DISABLED',
        credentialsEncrypted: encryptJson(credentials),
        configJson: config,
      });
    }

    const settings = (auth.tenant.settingsJson ?? {}) as Record<string, unknown>;
    const existingWhatsapp = (settings.whatsapp ?? {}) as Record<string, unknown>;
    const [freshTenant] = await tx.select().from(tenants).where(eq(tenants.id, auth.tenant.id)).limit(1);
    await tx
      .update(tenants)
      .set({
        whatsappEnabled: body.enabled ?? freshTenant.whatsappEnabled,
        settingsJson: {
          ...(freshTenant.settingsJson ?? {}),
          whatsapp: {
            ...existingWhatsapp,
            ...(body.welcome ? { welcome: body.welcome } : {}),
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, auth.tenant.id));
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.whatsapp.updated',
    entity: 'provider',
    meta: { enabled: body.enabled },
    ip: requestIp(request),
  });

  const { invalidateTenantCache } = await import('@/lib/tenant');
  invalidateTenantCache();
  return ok({ updated: true });
});

const simulateSchema = z.object({
  phone: z.string().trim().min(10).max(20),
  text: z.string().trim().min(1).max(500),
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('whatsapp');
  const body = await parseJson(request, simulateSchema);
  const result = await simulateInbound({ tenant: auth.tenant, phone: body.phone, text: body.text });
  return ok({ result });
});
