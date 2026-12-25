import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { requirePermission } from '@/lib/auth';
import { writeAudit } from '@/lib/audit';
import { withTransaction } from '@/db';
import { whatsappMessages } from '@/db/schema';
import { getWhatsappProvider, sendWhatsappText } from '@/lib/messaging';
import { enforceRateLimit } from '@/lib/rate-limit';
import { normalizeNigerianPhone, toWhatsappId } from '@/lib/validation';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  phone: z.string().trim().min(10).max(25).optional(),
});

/**
 * Sends a real WhatsApp message through Meta's /messages endpoint. The read-only
 * credential check can succeed while the token lacks whatsapp_business_messaging
 * permission, so this is the only reliable outbound test.
 */
export const POST = withApi(async (request) => {
  const auth = await requirePermission('whatsapp');
  await enforceRateLimit(`whatsapp-test-send:${auth.user.id}`, 6, 3600, auth.tenant.id);
  const body = await parseJson(request, schema);

  const phone = normalizeNigerianPhone(body.phone ?? auth.user.phone);
  if (!phone) {
    throw new ApiError(422, 'Enter a valid Nigerian phone number for the test', 'invalid_phone');
  }
  const to = toWhatsappId(phone);

  const provider = await getWhatsappProvider(auth.tenant.id);
  if (!provider || provider.provider.status !== 'ACTIVE') {
    throw new ApiError(
      422,
      'Turn the WhatsApp bot on before sending a test message.',
      'whatsapp_disabled',
    );
  }

  const message = `TekB WhatsApp test\n\nOutbound messaging is working for ${auth.tenant.name}.`;
  const result = await sendWhatsappText(auth.tenant.id, to, message);

  await withTransaction(async (tx) =>
    tx.insert(whatsappMessages).values({
      tenantId: auth.tenant.id,
      waId: to,
      direction: 'OUTBOUND',
      body: message,
      status: result.ok ? 'SENT' : 'FAILED',
      messageId: result.messageId ?? null,
      payloadJson: result.ok
        ? null
        : {
            error: result.error,
            errorHint: result.errorHint,
            errorTitle: result.errorTitle,
            errorDetail: result.errorDetail,
            errorCode: result.errorCode,
            errorSubcode: result.errorSubcode,
            errorType: result.errorType,
            traceId: result.traceId,
            httpStatus: result.httpStatus,
          },
    }),
  );

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.whatsapp.test_sent',
    entity: 'provider',
    entityId: provider.provider.id,
    meta: {
      to,
      ok: result.ok,
      errorCode: result.errorCode ?? null,
      errorSubcode: result.errorSubcode ?? null,
    },
    ip: requestIp(request),
  });

  return ok({ result, to });
});
