import type { TenantSettings } from '@/db/schema';

/** Keep admin discount input within a sane 0–100% range. */
export function normalizeDiscountBps(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(10_000, Math.max(0, Math.round(parsed)));
}

/**
 * Recharge PINs are sold below face value. A tenant-wide discount, when set,
 * recalculates the customer price from the face value; otherwise the price
 * configured on the PIN product is used. Exam PINs are priced per product.
 */
export function pinSellingPrice(
  product: { faceValue: number; price: number },
  settings: TenantSettings | null | undefined,
  service: string = 'RECHARGE_PIN',
): number {
  if (service !== 'RECHARGE_PIN') return product.price;
  const discountBps = normalizeDiscountBps(settings?.pinDiscountBps);
  if (discountBps > 0 && product.faceValue > 0) {
    return Math.max(0, Math.round(product.faceValue * (1 - discountBps / 10_000)));
  }
  return product.price;
}
