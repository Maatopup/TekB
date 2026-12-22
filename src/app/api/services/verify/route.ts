import { requireUser } from '@/lib/auth';
import { ok, parseJson, withApi } from '@/lib/api';
import { verifyCustomerSchema } from '@/lib/validation';
import { verifyCustomer } from '@/lib/services/verification';
import { enforceRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  await enforceRateLimit(`verify:${auth.tenant.id}:${auth.user.id}`, 20, 60, auth.tenant.id);
  const body = await parseJson(request, verifyCustomerSchema);
  const result = await verifyCustomer({
    tenant: auth.tenant,
    service: body.service,
    billerCode: body.billerCode,
    recipient: body.recipient,
    meterType: body.meterType,
  });
  return ok({ verification: result });
});
