export interface DataPlanLike {
  id: string;
  code: string;
  network: string;
  name: string;
  size: string | null;
  validity: string | null;
  price: number;
  metadata?: Record<string, unknown> | null;
}

export interface DataCategory {
  value: string;
  label: string;
  days: number | null;
}

const DAYS_PATTERN = /(\d+)\s*day/i;

export function planValidityDays(plan: DataPlanLike): number | null {
  const source = `${plan.validity ?? ''} ${plan.name ?? ''}`;
  const match = source.match(DAYS_PATTERN);
  if (!match) return null;
  const days = Number(match[1]);
  return Number.isFinite(days) && days > 0 ? days : null;
}

function categoryPrefix(plan: DataPlanLike): string {
  const meta = plan.metadata ?? {};
  const explicit = typeof meta.category === 'string' ? meta.category : typeof meta.planType === 'string' ? meta.planType : '';
  const source = `${explicit} ${plan.name} ${plan.code}`.toLowerCase();
  if (/data[\s_-]*share|shareable/.test(source)) return 'DATA SHARE';
  if (source.includes('gift')) return 'GIFTING';
  if (/\bcg\b|corporate/.test(source)) return 'CG';
  if (source.includes('sme')) return 'SME';
  return 'SME';
}

export function categoryLabel(plan: DataPlanLike): string {
  const meta = plan.metadata ?? {};
  if (typeof meta.category === 'string' && meta.category.trim()) return meta.category.trim().toUpperCase();
  const days = planValidityDays(plan);
  return days ? `${categoryPrefix(plan)} ${days} DAYS` : categoryPrefix(plan);
}

export function categoryValue(plan: DataPlanLike): string {
  return categoryLabel(plan).toLowerCase().replace(/\s+/g, '-');
}

export function categoryOptions(plans: DataPlanLike[]): DataCategory[] {
  const map = new Map<string, DataCategory>();
  for (const plan of plans) {
    const label = categoryLabel(plan);
    const value = categoryValue(plan);
    if (!map.has(value)) map.set(value, { value, label, days: planValidityDays(plan) });
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.days === null && b.days !== null) return 1;
    if (a.days !== null && b.days === null) return -1;
    if (a.days !== null && b.days !== null && a.days !== b.days) return a.days - b.days;
    return a.label.localeCompare(b.label);
  });
}

export function normalizeNigerianPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length === 13) return `0${digits.slice(3)}`;
  if (digits.startsWith('0')) return digits.slice(0, 11);
  if (digits.length === 10) return `0${digits}`;
  return digits.slice(0, 11);
}

export function isValidNigerianPhone(input: string): boolean {
  return /^0[789][01]\d{8}$/.test(normalizeNigerianPhone(input));
}

export function detectNetwork(input: string, prefixes: Record<string, string[]>): string | null {
  const phone = normalizeNigerianPhone(input);
  if (phone.length < 4) return null;
  const prefix = phone.slice(0, 4);
  for (const [network, values] of Object.entries(prefixes)) {
    if (values.includes(prefix)) return network;
  }
  return null;
}
