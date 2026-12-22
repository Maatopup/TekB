/**
 * All monetary values are integers in kobo (1 NGN = 100 kobo).
 * Never use floating point for balances or ledger amounts.
 */
export const KOBO_PER_NAIRA = 100;

export function nairaToKobo(value: number | string): number {
  const numeric = typeof value === 'string' ? Number(value.replace(/[^0-9.-]/g, '')) : value;
  if (!Number.isFinite(numeric)) return 0;
  return Math.round(numeric * KOBO_PER_NAIRA);
}

export function koboToNaira(kobo: number): number {
  return Math.round(kobo) / KOBO_PER_NAIRA;
}

export function formatNaira(kobo: number | null | undefined, options?: { compact?: boolean; decimals?: boolean }): string {
  const value = koboToNaira(kobo ?? 0);
  if (options?.compact && Math.abs(value) >= 1_000_000) {
    return `₦${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  }
  if (options?.compact && Math.abs(value) >= 10_000) {
    return `₦${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}k`;
  }
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: options?.decimals ? 2 : 0,
    maximumFractionDigits: options?.decimals ? 2 : 0,
  }).format(value);
}

/** Formats a kobo amount without the ₦ symbol (for inputs). */
export function nairaInput(kobo: number): string {
  return koboToNaira(kobo).toLocaleString('en-NG', { maximumFractionDigits: 2 });
}

export function sumKobo(values: number[]): number {
  return values.reduce((acc, v) => acc + Math.round(v), 0);
}

export function percentOfKobo(kobo: number, bps: number): number {
  return Math.round((kobo * bps) / 10_000);
}
