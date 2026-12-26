import { and, eq } from 'drizzle-orm';
import { withTransaction } from '@/db';
import { storefrontOrders } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { storefrontOrderStatusSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withApi(async (request) => {
  const auth = await requirePermission('storefront');
  const data = await parseJson(request, storefrontOrderStatusSchema);
  const [existing] = await withTransaction(async (tx) => {
    const rows = await tx
      .select()
      .from(storefrontOrders)
      .where(
        and(eq(storefrontOrders.id, data.id), eq(storefrontOrders.tenantId, auth.tenant.id)),
      )
      .limit(1);
    const order = rows[0];
    if (!order) throw new ApiError(404, 'Order not found', 'not_found');
    if (!order.shippingJson) {
      throw new ApiError(422, 'Only shipped orders can be updated here', 'not_shipping_order');
    }
    return tx
      .update(storefrontOrders)
      .set({ status: data.status, updatedAt: new Date() })
      .where(eq(storefrontOrders.id, data.id))
      .returning();
  });
  return ok({ order: existing });
});
