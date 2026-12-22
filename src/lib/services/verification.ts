import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { billers } from '@/db/schema';
import { getAdapter } from '@/lib/providers';
import { ApiError } from '@/lib/api';
import type { Tenant } from '@/lib/types';
import type { ServiceType } from '@/lib/constants';
import { getProviderRoutes, recordProviderHealth } from './routing';
import { issueVerificationToken } from './verification-token';

/**
 * Resolves the provider's own ID for a biller. The catalog UI stores a single
 * "Provider code" under `primary`, while seeded/advanced configs can target a
 * specific provider by id or slug.
 */
export function resolveBillerProviderCode(
  codes: Record<string, string> | null | undefined,
  providerId: string,
  providerSlug: string,
  fallback: string,
): string {
  const value = codes?.[providerId] ?? codes?.[providerSlug] ?? codes?.primary ?? fallback;
  return typeof value === 'string' ? value.trim() : fallback.trim();
}

/** Turns a provider-side configuration complaint into a fixable admin action. */
function providerConfigurationMessage(message: string, billerName: string, providerName: string): string | null {
  if (!/unit\s*provider\s*id|provider\s*id\s*(is\s*)?required|provider.*not\s*configured|invalid\s*provider/i.test(message)) {
    return null;
  }
  return `The ${providerName} unit provider ID for ${billerName} is missing or rejected. Add or correct it in Admin → Plans & billers → Edit ${billerName} → Provider unit IDs, using the ID from the ${providerName} dashboard.`;
}

export interface CustomerVerification {
  customerName: string;
  address?: string;
  meterType?: string;
  accountNumber: string;
  billerName: string;
  verificationToken: string;
  providerName: string;
}

/**
 * Verifies a meter or smartcard number with the configured provider chain
 * before any money leaves the customer's wallet. Returns signed proof of the
 * verified customer name, which the purchase API requires.
 */
export async function verifyCustomer(input: {
  tenant: Tenant;
  service: Extract<ServiceType, 'ELECTRICITY' | 'CABLE'>;
  billerCode: string;
  recipient: string;
  meterType?: string;
}): Promise<CustomerVerification> {
  const [biller] = await db
    .select()
    .from(billers)
    .where(
      and(
        eq(billers.tenantId, input.tenant.id),
        eq(billers.service, input.service),
        eq(billers.code, input.billerCode),
        eq(billers.isActive, true),
      ),
    )
    .limit(1);
  if (!biller) throw new ApiError(404, 'Biller not found', 'biller_not_found');

  const recipient = input.recipient.replace(/\s/g, '');
  if (!/^\d{6,20}$/.test(recipient)) {
    throw new ApiError(422, 'Enter a valid meter / smartcard number', 'invalid_recipient');
  }

  if (!biller.requiresValidation) {
    const token = await issueVerificationToken({
      tenantId: input.tenant.id,
      service: input.service,
      billerCode: biller.code,
      recipient,
      meterType: input.meterType,
      customerName: 'Walk-in customer',
    });
    return {
      customerName: 'Walk-in customer',
      accountNumber: recipient,
      billerName: biller.name,
      verificationToken: token,
      providerName: 'none',
    };
  }

  const routes = await getProviderRoutes(input.tenant.id, input.service);
  if (routes.length === 0) {
    throw new ApiError(503, 'Customer verification is temporarily unavailable. Please try again shortly.', 'verification_unavailable');
  }

  let lastError = 'We could not verify this customer number.';
  for (const route of routes) {
    const adapter = getAdapter(route.provider.adapterKey);
    if (!adapter?.verify) continue;
    const providerBillerCode = resolveBillerProviderCode(
      biller.providerCodesJson,
      route.provider.id,
      route.provider.slug,
      biller.code,
    );

    try {
      const result = await adapter.verify({
        tenant: input.tenant,
        provider: route.provider,
        credentials: route.credentials,
        config: (route.provider.configJson ?? {}) as Record<string, unknown>,
        service: input.service,
        billerCode: biller.code,
        providerBillerCode,
        recipient,
        meterType: input.meterType,
      });
      // A reachability failure is our network, not a bad customer number.
      const networkFailure = /Could not reach|timed out before the provider/i.test(result.message ?? '');
      await recordProviderHealth({
        tenantId: input.tenant.id,
        providerId: route.provider.id,
        success: result.success,
        latencyMs: 0,
        error: result.success ? null : result.message,
        definitive: !networkFailure,
      });
      if (result.success && result.customerName) {
        const verificationToken = await issueVerificationToken({
          tenantId: input.tenant.id,
          service: input.service,
          billerCode: biller.code,
          recipient,
          meterType: input.meterType,
          customerName: result.customerName,
        });
        return {
          customerName: result.customerName,
          address: result.address,
          meterType: result.meterType ?? input.meterType,
          accountNumber: recipient,
          billerName: biller.name,
          verificationToken,
          providerName: route.provider.name,
        };
      }
      const configurationMessage = providerConfigurationMessage(
        result.message ?? '',
        biller.name,
        route.provider.name,
      );
      lastError = configurationMessage ?? result.message ?? lastError;
    } catch (error) {
      lastError = (error as Error).message;
    }
  }

  throw new ApiError(422, lastError, 'verification_failed');
}
