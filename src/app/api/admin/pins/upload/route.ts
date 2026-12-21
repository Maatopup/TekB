import { requirePermission } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { uploadPinsSchema } from '@/lib/validation';
import { uploadPins } from '@/lib/services/pins';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const auth = await requirePermission('pins');
  const body = await parseJson(request, uploadPinsSchema);
  const result = await uploadPins({
    tenantId: auth.tenant.id,
    productId: body.productId,
    pins: body.pins,
    notes: body.notes,
    actorId: auth.user.id,
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.pins.uploaded',
    entity: 'pin_batch',
    entityId: result.batchId,
    meta: { inserted: result.inserted, duplicates: result.duplicates },
    ip: requestIp(request),
  });

  return ok({ result }, { status: 201 });
});
