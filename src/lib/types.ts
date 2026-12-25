import type { ServiceType } from './constants';
import type { tenants, users, sessions, wallets, providers } from '@/db/schema';

export type { ProviderConfig, ProviderMappings } from '@/db/schema';

export type Tenant = typeof tenants.$inferSelect;
export type User = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type Wallet = typeof wallets.$inferSelect;
export type ProviderRow = typeof providers.$inferSelect;

export interface AuthContext {
  tenant: Tenant;
  user: User;
  session: SessionRow;
}

export interface PurchaseInput {
  service: ServiceType;
  /** Plan code for DATA/AIRTIME or product code for PINs */
  planCode?: string;
  billerCode?: string;
  /** Phone number, meter number or smartcard number */
  recipient: string;
  /** Amount in kobo (airtime/electricity). Always server-validated. */
  amount?: number;
  network?: string;
  meterType?: string;
  recipientName?: string;
  /** Optional name printed on a purchased recharge card. */
  businessName?: string;
  pinProductId?: string;
  channel?: 'WEB' | 'ANDROID' | 'WHATSAPP' | 'STORE' | 'API';
  idempotencyKey?: string;
  storefrontItemId?: string;
  /** Selected storefront variation options, keyed by variation name. */
  storefrontVariation?: Record<string, string>;
  /** Verified customer token from the verification step */
  verificationToken?: string;
}

export type ProviderOutcome = 'SUCCESS' | 'FAILED' | 'PENDING' | 'UNKNOWN';

export interface ProviderResult {
  outcome: ProviderOutcome;
  providerRef?: string;
  message?: string;
  customerName?: string;
  token?: string;
  units?: string;
  pins?: Array<{ serial: string; pin: string }>;
  raw?: unknown;
  httpStatus?: number;
  latencyMs?: number;
  errorCode?: string;
  /** Definitive = the provider confirmed the outcome; safe to refund/retry. */
  definitive: boolean;
}

export interface ProviderRequest {
  tenant: Tenant;
  provider: ProviderRow;
  credentials: Record<string, string>;
  config: Record<string, unknown>;
  transaction: {
    reference: string;
    service: ServiceType;
    recipient: string;
    amount: number;
    network?: string | null;
    planCode?: string | null;
    planName?: string | null;
    billerCode?: string | null;
    meterType?: string | null;
    providerProductCode?: string | null;
    providerBillerCode?: string | null;
  };
}

export interface VerifyRequest {
  tenant: Tenant;
  provider: ProviderRow;
  credentials: Record<string, string>;
  config: Record<string, unknown>;
  service: ServiceType;
  billerCode: string;
  providerBillerCode?: string;
  recipient: string;
  meterType?: string;
}

export interface VerifyResult {
  success: boolean;
  customerName?: string;
  address?: string;
  meterType?: string;
  accountNumber?: string;
  message?: string;
  raw?: unknown;
  /** Signed server-side token proving verification happened moments ago. */
  verificationToken?: string;
}

export interface ProviderAdapter {
  key: string;
  /** Human readable name used in attempt logs. */
  label: string;
  supports(service: ServiceType): boolean;
  purchase(request: ProviderRequest): Promise<ProviderResult>;
  verify?(request: VerifyRequest): Promise<VerifyResult>;
  testConnection(
    provider: ProviderRow,
    credentials: Record<string, string>,
  ): Promise<{ ok: boolean; verified?: boolean; message: string; latencyMs: number }>;
}

export interface RouteProvider {
  provider: ProviderRow;
  serviceRowId: string;
  priority: number;
  credentials: Record<string, string>;
}
