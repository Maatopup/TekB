import type { TenantSettings } from '@/db/schema';

/**
 * Replaces the old brand name in every string held by tenant settings.
 * Branding copy (SEO title, WhatsApp welcome, storefront hero, support hours)
 * is admin-editable free text, so renaming the website must carry those
 * references along instead of leaving the previous name behind.
 */
export function renameBrandInSettings(
  settings: TenantSettings | null | undefined,
  oldName: string,
  newName: string,
): TenantSettings | null | undefined {
  if (!settings || !oldName || oldName === newName) return settings;

  const replace = (value: unknown): unknown => {
    if (typeof value === 'string') return value.split(oldName).join(newName);
    if (Array.isArray(value)) return value.map(replace);
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, child]) => [key, replace(child)]),
      );
    }
    return value;
  };

  return replace(settings) as TenantSettings;
}

export function renameBrandText(
  value: string | null | undefined,
  oldName: string,
  newName: string,
): string | null | undefined {
  if (!value || !oldName || oldName === newName) return value;
  return value.split(oldName).join(newName);
}

/**
 * Keeps the configured SMTP address but swaps the visible sender name for the
 * current brand, so emails do not keep showing the previous website name.
 */
export function brandEmailFrom(name: string, configuredFrom: string): string {
  const match = configuredFrom.match(/<([^>]+)>/);
  const address = match?.[1]?.trim() ?? (configuredFrom.includes('@') ? configuredFrom.trim() : '');
  const display = name.replace(/["\\\r\n]/g, '').trim();
  if (!address || !display) return configuredFrom;
  return `"${display}" <${address}>`;
}
