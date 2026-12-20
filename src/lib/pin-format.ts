/** Splits a recharge PIN into readable 4-character groups, e.g. 2001 5003 0007 5011. */
export function groupPin(pin: string): string {
  return pin.replace(/[^A-Za-z0-9]/g, '').replace(/(.{4})/g, '$1 ').trim();
}

/**
 * Face value in kobo for older PIN transactions that predate meta.faceValue.
 * Falls back to the amount actually charged when the product name has no value.
 */
export function deriveFaceValueKobo(productName: string, fallbackAmount: number): number {
  const match = /(?:₦|NGN\s*)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(productName);
  if (!match) return fallbackAmount;
  const naira = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(naira) || naira <= 0) return fallbackAmount;
  return Math.round(naira * 100);
}
