import { requirePermission } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { revealKycId, reviewKyc } from '@/lib/services/kyc';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).optional(),
});

export const POST = withApi(async (request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('kyc');
  const { id } = await context.params;
  const body = await parseJson(request, schema);
  const result = await reviewKyc({
    tenant: auth.tenant,
    submissionId: id,
    actorId: auth.user.id,
    decision: body.decision,
    note: body.note,
    ip: requestIp(request),
  });
  return ok({ result });
});

export const GET = withApi(async (_request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('kyc');
  const { id } = await context.params;
  const result = await revealKycId(auth.tenant.id, id);
  await import('@/lib/audit').then(({ writeAudit }) =>
    writeAudit({
      tenantId: auth.tenant.id,
      actorId: auth.user.id,
      action: 'admin.kyc.reveal_id',
      entity: 'kyc_submission',
      entityId: id,
    }),
  );
  return ok({ idNumber: result.idNumber });
});
