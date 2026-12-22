import { requireUser } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { kycSubmitSchema } from '@/lib/validation';
import { getKycForUser, submitKyc } from '@/lib/services/kyc';
import { enforceRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requireUser();
  const kyc = await getKycForUser(auth.tenant.id, auth.user.id);
  return ok({ kyc });
});

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  await enforceRateLimit(`kyc:${auth.tenant.id}:${auth.user.id}`, 5, 3600, auth.tenant.id);
  const body = await parseJson(request, kycSubmitSchema);
  const submission = await submitKyc({
    tenant: auth.tenant,
    userId: auth.user.id,
    idType: body.idType,
    idNumber: body.idNumber,
    fullName: body.fullName,
    dateOfBirth: body.dateOfBirth || undefined,
    documentUrl: body.documentUrl || undefined,
  });
  void requestIp;
  return ok(
    {
      submission: {
        id: submission.id,
        status: submission.status,
        idType: submission.idType,
        idNumberMasked: submission.idNumberMasked,
      },
    },
    { status: 201 },
  );
});
