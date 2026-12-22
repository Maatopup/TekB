import { requireUser } from '@/lib/auth';
import { isAdminRole } from '@/lib/constants';
import { ApiError, ok, paginationParams, parseJson, requestIp, withApi } from '@/lib/api';
import { transactionSchema } from '@/lib/validation';
import { purchase, listTransactions } from '@/lib/services/purchase';
import { assertTransactionPin } from '@/lib/auth';
import { enforceRateLimit } from '@/lib/rate-limit';
import { writeAudit } from '@/lib/audit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = transactionSchema.extend({ transactionPin: z.string().max(8).optional() });

export const GET = withApi(async (request) => {
  const auth = await requireUser();
  const { page, limit, offset } = paginationParams(request, 20);
  const url = new URL(request.url);
  const result = await listTransactions({
    tenantId: auth.tenant.id,
    userId: auth.user.id,
    status: url.searchParams.get('status') ?? undefined,
    service: url.searchParams.get('service') ?? undefined,
    search: url.searchParams.get('q') ?? undefined,
    limit,
    offset,
  });
  return ok({ ...result, page, limit });
});

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  await enforceRateLimit(`tx:${auth.tenant.id}:${auth.user.id}`, 30, 60, auth.tenant.id);

  const body = await parseJson(request, bodySchema);
  await assertTransactionPin(auth.user, body.transactionPin);

  let amountKobo = body.amount;
  if (['AIRTIME', 'ELECTRICITY'].includes(body.service)) {
    if (!body.amount || body.amount <= 0) throw new ApiError(422, 'Enter an amount', 'amount_required');
    amountKobo = Math.round(body.amount * 100);
  }

  const result = await purchase(auth.tenant, auth.user, {
    service: body.service,
    planCode: body.planCode,
    network: body.network,
    billerCode: body.billerCode,
    recipient: body.recipient ?? '',
    amount: amountKobo,
    meterType: body.meterType,
    recipientName: body.recipientName,
    businessName: body.businessName,
    channel: body.channel ?? 'WEB',
    idempotencyKey: body.idempotencyKey,
    verificationToken: body.verificationToken,
    storefrontItemId: body.storefrontItemId,
    storefrontVariation: body.storefrontVariation,
    pinProductId: body.pinProductId,
  });

  const responseResult = { ...result };
  if (!isAdminRole(auth.user.role)) delete responseResult.attempts;

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'transaction.created',
    entity: 'transaction',
    entityId: result.transactionId,
    meta: { service: result.service, status: result.status, amountKobo: result.amountKobo },
    ip: requestIp(request),
  });

  return ok({ result: responseResult }, { status: 201 });
});
