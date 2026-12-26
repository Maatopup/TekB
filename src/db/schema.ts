import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdateFn(() => new Date());

const ts = (name: string) => integer(name, { mode: 'timestamp_ms' });

const money = (name: string) => integer(name, { mode: 'number' }).notNull().default(0);

type Json = Record<string, unknown>;

const json = (name: string) => text(name, { mode: 'json' }).$type<Json | null>();

/* -------------------------------------------------------------------------- */
/* Tenancy                                                                     */
/* -------------------------------------------------------------------------- */

export const tenants = sqliteTable(
  'tenants',
  {
    id: id(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    legalName: text('legal_name'),
    domain: text('domain'),
    status: text('status').notNull().default('ACTIVE'),
    isPlatform: integer('is_platform', { mode: 'boolean' }).notNull().default(false),
    logoUrl: text('logo_url'),
    faviconUrl: text('favicon_url'),
    primaryColor: text('primary_color').notNull().default('#0F766E'),
    accentColor: text('accent_color').notNull().default('#F59E0B'),
    tagline: text('tagline'),
    description: text('description'),
    supportEmail: text('support_email'),
    supportPhone: text('support_phone'),
    whatsappNumber: text('whatsapp_number'),
    address: text('address'),
    currency: text('currency').notNull().default('NGN'),
    timezone: text('timezone').notNull().default('Africa/Lagos'),
    apiMode: text('api_mode').notNull().default('SANDBOX'),
    kycRequiredForFunding: integer('kyc_required_for_funding', { mode: 'boolean' })
      .notNull()
      .default(true),
    storefrontEnabled: integer('storefront_enabled', { mode: 'boolean' }).notNull().default(true),
    referralEnabled: integer('referral_enabled', { mode: 'boolean' }).notNull().default(true),
    whatsappEnabled: integer('whatsapp_enabled', { mode: 'boolean' }).notNull().default(false),
    maintenanceMode: integer('maintenance_mode', { mode: 'boolean' }).notNull().default(false),
    settingsJson: json('settings_json').$type<TenantSettings | null>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('tenants_slug_uq').on(t.slug), uniqueIndex('tenants_domain_uq').on(t.domain)],
);

export const tenantAssets = sqliteTable(
  'tenant_assets',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    mimeType: text('mime_type').notNull(),
    dataBase64: text('data_base64').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('tenant_assets_tenant_kind_uq').on(t.tenantId, t.kind)],
);

export type TenantSettings = {
  fees?: { fundingFeeBps?: number; minFunding?: number; maxFunding?: number };
  limits?: { dailySpend?: number; singleTransaction?: number };
  airtimeDiscountBps?: number;
  pinDiscountBps?: number;
  notifications?: Record<string, { email?: boolean; sms?: boolean; push?: boolean; whatsapp?: boolean }>;
  whatsapp?: { welcome?: string; menu?: string; sessionMinutes?: number };
  storefront?: { heroTitle?: string; heroSubtitle?: string; announcement?: string };
  supportHours?: string;
  seo?: { title?: string; description?: string };
};

/* -------------------------------------------------------------------------- */
/* Users, KYC, sessions                                                        */
/* -------------------------------------------------------------------------- */

export const users = sqliteTable(
  'users',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    passwordHash: text('password_hash').notNull(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    role: text('role').notNull().default('USER'),
    status: text('status').notNull().default('ACTIVE'),
    permissionsJson: text('permissions_json', { mode: 'json' }).$type<string[] | null>(),
    emailVerifiedAt: ts('email_verified_at'),
    phoneVerifiedAt: ts('phone_verified_at'),
    kycStatus: text('kyc_status').notNull().default('UNVERIFIED'),
    kycLevel: integer('kyc_level').notNull().default(0),
    referralCode: text('referral_code').notNull(),
    referredById: text('referred_by_id').references((): AnySQLiteColumn => users.id),
    avatarUrl: text('avatar_url'),
    transactionPinHash: text('transaction_pin_hash'),
    notifyEmail: integer('notify_email', { mode: 'boolean' }).notNull().default(true),
    notifySms: integer('notify_sms', { mode: 'boolean' }).notNull().default(false),
    notifyPush: integer('notify_push', { mode: 'boolean' }).notNull().default(true),
    notifyWhatsapp: integer('notify_whatsapp', { mode: 'boolean' }).notNull().default(false),
    shippingName: text('shipping_name'),
    shippingPhone: text('shipping_phone'),
    shippingStreet: text('shipping_street'),
    shippingCity: text('shipping_city'),
    shippingState: text('shipping_state'),
    lastLoginAt: ts('last_login_at'),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: ts('locked_until'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_tenant_email_uq').on(t.tenantId, t.email),
    uniqueIndex('users_tenant_phone_uq').on(t.tenantId, t.phone),
    uniqueIndex('users_referral_code_uq').on(t.referralCode),
    index('users_tenant_created_idx').on(t.tenantId, t.createdAt),
    index('users_tenant_kyc_idx').on(t.tenantId, t.kycStatus),
  ],
);

export const emailVerificationTokens = sqliteTable(
  'email_verification_tokens',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: ts('expires_at').notNull(),
    usedAt: ts('used_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('email_verification_tokens_hash_uq').on(t.tokenHash),
    index('email_verification_tokens_user_idx').on(t.userId, t.createdAt),
  ],
);

export const kycSubmissions = sqliteTable(
  'kyc_submissions',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    level: integer('level').notNull().default(1),
    idType: text('id_type').notNull(),
    idNumberEncrypted: text('id_number_encrypted').notNull(),
    idNumberMasked: text('id_number_masked').notNull(),
    fullName: text('full_name'),
    dateOfBirth: text('date_of_birth'),
    documentUrl: text('document_url'),
    selfieUrl: text('selfie_url'),
    status: text('status').notNull().default('PENDING'),
    provider: text('provider').notNull().default('MANUAL'),
    providerReference: text('provider_reference'),
    reviewNote: text('review_note'),
    reviewedById: text('reviewed_by_id').references(() => users.id),
    verifiedAt: ts('verified_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('kyc_tenant_status_idx').on(t.tenantId, t.status),
    index('kyc_user_created_idx').on(t.userId, t.createdAt),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    platform: text('platform').notNull().default('WEB'),
    createdAt: createdAt(),
    lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
  },
  (t) => [
    uniqueIndex('sessions_token_uq').on(t.tokenHash),
    index('sessions_user_expiry_idx').on(t.userId, t.expiresAt),
  ],
);

export const apiKeys = sqliteTable(
  'api_keys',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    keyHash: text('key_hash').notNull(),
    scopes: text('scopes').notNull().default('transactions:read,transactions:write'),
    lastUsedAt: ts('last_used_at'),
    revokedAt: ts('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('api_keys_hash_uq').on(t.keyHash), index('api_keys_tenant_idx').on(t.tenantId)],
);

/* -------------------------------------------------------------------------- */
/* Wallets & funding                                                           */
/* -------------------------------------------------------------------------- */

export const wallets = sqliteTable(
  'wallets',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    balance: money('balance'),
    ledgerBalance: money('ledger_balance'),
    currency: text('currency').notNull().default('NGN'),
    status: text('status').notNull().default('ACTIVE'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('wallets_user_uq').on(t.userId), index('wallets_tenant_idx').on(t.tenantId)],
);

export const walletLedger = sqliteTable(
  'wallet_ledger',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    walletId: text('wallet_id')
      .notNull()
      .references(() => wallets.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    source: text('source').notNull(),
    amount: money('amount'),
    balanceBefore: money('balance_before'),
    balanceAfter: money('balance_after'),
    reference: text('reference').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull().default('POSTED'),
    paymentId: text('payment_id'),
    transactionId: text('transaction_id'),
    metadataJson: json('metadata_json'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('wallet_ledger_reference_uq').on(t.reference),
    index('wallet_ledger_tenant_created_idx').on(t.tenantId, t.createdAt),
    index('wallet_ledger_wallet_created_idx').on(t.walletId, t.createdAt),
    index('wallet_ledger_user_created_idx').on(t.userId, t.createdAt),
  ],
);

export const reservedAccounts = sqliteTable(
  'reserved_accounts',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull().default('PAYVESSEL'),
    bankName: text('bank_name').notNull(),
    bankCode: text('bank_code').notNull(),
    accountNumber: text('account_number').notNull(),
    accountName: text('account_name').notNull(),
    accountType: text('account_type').notNull().default('STATIC'),
    trackingReference: text('tracking_reference').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    rawJson: json('raw_json'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('reserved_accounts_user_uq').on(t.userId),
    uniqueIndex('reserved_accounts_tracking_uq').on(t.trackingReference),
    index('reserved_accounts_tenant_number_idx').on(t.tenantId, t.accountNumber),
  ],
);

export const payments = sqliteTable(
  'payments',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    reference: text('reference').notNull(),
    provider: text('provider').notNull().default('PAYVESSEL'),
    providerRef: text('provider_ref'),
    method: text('method').notNull().default('RESERVED_ACCOUNT'),
    amount: money('amount'),
    fee: money('fee'),
    status: text('status').notNull().default('PENDING'),
    narration: text('narration'),
    senderName: text('sender_name'),
    senderBank: text('sender_bank'),
    accountNumber: text('account_number'),
    paidAt: ts('paid_at'),
    rawJson: json('raw_json'),
    walletReference: text('wallet_reference'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('payments_reference_uq').on(t.reference),
    uniqueIndex('payments_wallet_reference_uq').on(t.walletReference),
    index('payments_tenant_status_idx').on(t.tenantId, t.status),
    index('payments_user_created_idx').on(t.userId, t.createdAt),
  ],
);

/* -------------------------------------------------------------------------- */
/* Providers & routing                                                         */
/* -------------------------------------------------------------------------- */

export const providers = sqliteTable(
  'providers',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    adapterKey: text('adapter_key').notNull(),
    kind: text('kind').notNull().default('VTU'),
    status: text('status').notNull().default('ACTIVE'),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
    baseUrl: text('base_url'),
    credentialsEncrypted: text('credentials_encrypted'),
    configJson: json('config_json').$type<ProviderConfig | null>(),
    secretsLastFour: text('secrets_last_four'),
    healthStatus: text('health_status').notNull().default('UNKNOWN'),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    successCount: integer('success_count').notNull().default(0),
    failureCount: integer('failure_count').notNull().default(0),
    avgLatencyMs: integer('avg_latency_ms').notNull().default(0),
    lastCheckedAt: ts('last_checked_at'),
    lastError: text('last_error'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('providers_tenant_slug_uq').on(t.tenantId, t.slug),
    index('providers_tenant_kind_status_idx').on(t.tenantId, t.kind, t.status),
  ],
);

export type ProviderConfig = {
  timeoutMs?: number;
  authType?: 'bearer' | 'api-key' | 'header-pair' | 'query' | 'basic' | 'basic-token' | 'session-token' | 'auto' | 'none';
  /** Optional prefix for basic auth, e.g. "Basic". Defaults to Basic/basic-token. */
  basicAuthPrefix?: string;
  /** POST here with Basic username:password to receive a short-lived AccessToken. */
  tokenEndpoint?: string;
  tokenMethod?: 'POST' | 'GET';
  /** Prefix on the credential exchange, e.g. "Basic" (default). */
  tokenAuthPrefix?: string;
  /** Prefix on the purchase call, e.g. "Token" (default) or "Bearer". */
  tokenHeaderPrefix?: string;
  /** JSON field holding the access token (default AccessToken). */
  tokenField?: string;
  /** Force a refresh interval instead of trusting expires_in. */
  tokenTtlSeconds?: number;
  /** Send data-plan IDs as JSON numbers rather than strings. */
  planIdAsNumber?: boolean;
  authHeader?: string;
  apiKeyHeader?: string;
  apiSecretHeader?: string;
  endpoints?: Partial<Record<ServiceType, string>>;
  statusEndpoint?: string;
  verifyEndpoint?: string;
  verifyEndpoints?: Partial<Record<ServiceType, string>>;
  webhookSecretHeader?: string;
  mappings?: ProviderMappings;
  /** Provider network identifiers, e.g. { MTN: '1', GLO: '2' }. */
  networkCodes?: Record<string, string>;
  bankCodes?: string[];
  accountType?: 'STATIC' | 'DYNAMIC';
  businessId?: string;
  callbackUrl?: string;
  [key: string]: unknown;
};

export type ProviderMappings = {
  request?: Record<string, string>;
  /** Per-service overrides for `request` (electricity and cable use different fields). */
  requestByService?: Partial<Record<ServiceType, Record<string, string>>>;
  successPath?: string;
  messagePath?: string;
  referencePath?: string;
  statusPath?: string;
  customerNamePath?: string;
  tokenPath?: string;
  unitsPath?: string;
  pinPath?: string;
  serialPath?: string;
  successValues?: string[];
  pendingValues?: string[];
  failureValues?: string[];
};

export type ServiceType =
  | 'DATA'
  | 'AIRTIME'
  | 'ELECTRICITY'
  | 'CABLE'
  | 'RECHARGE_PIN'
  | 'EXAM_PIN';

export const providerServices = sqliteTable(
  'provider_services',
  {
    id: id(),
    tenantId: text('tenant_id').notNull(),
    providerId: text('provider_id')
      .notNull()
      .references(() => providers.id, { onDelete: 'cascade' }),
    service: text('service').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    priority: integer('priority').notNull().default(10),
    fallbackOrder: integer('fallback_order').notNull().default(0),
    configJson: json('config_json'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('provider_services_uq').on(t.providerId, t.service),
    index('provider_services_route_idx').on(t.tenantId, t.service, t.enabled, t.priority),
  ],
);

export const providerHealthLogs = sqliteTable(
  'provider_health_logs',
  {
    id: id(),
    tenantId: text('tenant_id').notNull(),
    providerId: text('provider_id')
      .notNull()
      .references(() => providers.id, { onDelete: 'cascade' }),
    success: integer('success', { mode: 'boolean' }).notNull(),
    latencyMs: integer('latency_ms').notNull().default(0),
    httpStatus: integer('http_status'),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('provider_health_provider_created_idx').on(t.providerId, t.createdAt)],
);

export const webhookEvents = sqliteTable(
  'webhook_events',
  {
    id: id(),
    tenantId: text('tenant_id').references(() => tenants.id),
    provider: text('provider').notNull(),
    eventType: text('event_type'),
    externalId: text('external_id').notNull(),
    signatureValid: integer('signature_valid', { mode: 'boolean' }).notNull().default(false),
    payloadJson: json('payload_json'),
    status: text('status').notNull().default('RECEIVED'),
    error: text('error'),
    attempts: integer('attempts').notNull().default(0),
    receivedAt: createdAt(),
    processedAt: ts('processed_at'),
  },
  (t) => [
    uniqueIndex('webhook_events_uq').on(t.provider, t.externalId),
    index('webhook_events_tenant_idx').on(t.tenantId, t.provider, t.receivedAt),
  ],
);

/* -------------------------------------------------------------------------- */
/* Catalogue                                                                   */
/* -------------------------------------------------------------------------- */

export const plans = sqliteTable(
  'plans',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    service: text('service').notNull().default('DATA'),
    network: text('network').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    size: text('size'),
    validity: text('validity'),
    price: money('price'),
    costPrice: money('cost_price'),
    providerCodesJson: json('provider_codes_json').$type<Record<string, string> | null>(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    metadataJson: json('metadata_json'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('plans_tenant_service_code_uq').on(t.tenantId, t.service, t.code),
    index('plans_tenant_service_network_idx').on(t.tenantId, t.service, t.network, t.isActive),
  ],
);

export const billers = sqliteTable(
  'billers',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    service: text('service').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    shortName: text('short_name'),
    logoUrl: text('logo_url'),
    providerCodesJson: json('provider_codes_json').$type<Record<string, string> | null>(),
    requiresValidation: integer('requires_validation', { mode: 'boolean' }).notNull().default(true),
    meterTypesJson: text('meter_types_json', { mode: 'json' }).$type<string[] | null>(),
    configJson: json('config_json'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('billers_tenant_service_code_uq').on(t.tenantId, t.service, t.code),
    index('billers_tenant_service_active_idx').on(t.tenantId, t.service, t.isActive),
  ],
);

export const pinProducts = sqliteTable(
  'pin_products',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    service: text('service').notNull(),
    providerKind: text('provider_kind').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    faceValue: money('face_value'),
    price: money('price'),
    costPrice: money('cost_price'),
    source: text('source').notNull().default('MANUAL'),
    providerId: text('provider_id'),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(10),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('pin_products_tenant_code_uq').on(t.tenantId, t.code),
    index('pin_products_tenant_service_idx').on(t.tenantId, t.service, t.isActive),
  ],
);

export const pinBatches = sqliteTable(
  'pin_batches',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => pinProducts.id, { onDelete: 'cascade' }),
    source: text('source').notNull().default('MANUAL_UPLOAD'),
    fileName: text('file_name'),
    quantity: integer('quantity').notNull(),
    unitCost: money('unit_cost'),
    notes: text('notes'),
    createdById: text('created_by_id'),
    createdAt: createdAt(),
  },
  (t) => [index('pin_batches_tenant_product_idx').on(t.tenantId, t.productId)],
);

export const pinItems = sqliteTable(
  'pin_items',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => pinProducts.id, { onDelete: 'cascade' }),
    batchId: text('batch_id').references(() => pinBatches.id),
    serial: text('serial').notNull(),
    pinEncrypted: text('pin_encrypted').notNull(),
    value: money('value'),
    status: text('status').notNull().default('AVAILABLE'),
    soldToId: text('sold_to_id').references(() => users.id),
    soldTransactionId: text('sold_transaction_id'),
    reservedAt: ts('reserved_at'),
    soldAt: ts('sold_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('pin_items_tenant_product_serial_uq').on(t.tenantId, t.productId, t.serial),
    index('pin_items_stock_idx').on(t.tenantId, t.productId, t.status),
  ],
);

/* -------------------------------------------------------------------------- */
/* Storefront                                                                  */
/* -------------------------------------------------------------------------- */

export interface StorefrontVariation {
  name: string;
  options: string[];
}

export interface StorefrontShippingAddress {
  name: string;
  phone: string;
  street: string;
  city: string;
  state: string;
}

export const storefrontCategories = sqliteTable(
  'storefront_categories',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('storefront_categories_tenant_slug_uq').on(t.tenantId, t.slug),
    index('storefront_categories_tenant_active_idx').on(t.tenantId, t.isActive),
  ],
);

export const storefrontItems = sqliteTable(
  'storefront_items',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    category: text('category').notNull().default('DATA'),
    price: money('price'),
    compareAtPrice: integer('compare_at_price', { mode: 'number' }),
    imageUrl: text('image_url'),
    badge: text('badge'),
    planCode: text('plan_code'),
    requiresShipping: integer('requires_shipping', { mode: 'boolean' }).notNull().default(false),
    variationsJson: text('variations_json', { mode: 'json' }).$type<StorefrontVariation[] | null>(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('storefront_items_tenant_slug_uq').on(t.tenantId, t.slug),
    index('storefront_items_tenant_active_idx').on(t.tenantId, t.isActive),
  ],
);

export const storefrontOrders = sqliteTable(
  'storefront_orders',
  {
    id: id(),
    tenantId: text('tenant_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id')
      .notNull()
      .references(() => storefrontItems.id),
    transactionId: text('transaction_id'),
    reference: text('reference').notNull(),
    amount: money('amount'),
    status: text('status').notNull().default('PENDING'),
    shippingJson: text('shipping_json', { mode: 'json' }).$type<StorefrontShippingAddress | null>(),
    variationJson: text('variation_json', { mode: 'json' }).$type<Record<string, string> | null>(),
    idempotencyKey: text('idempotency_key'),
    updatedAt: updatedAt(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('storefront_orders_reference_uq').on(t.reference),
    uniqueIndex('storefront_orders_tenant_idempotency_uq').on(t.tenantId, t.idempotencyKey),
    index('storefront_orders_tenant_created_idx').on(t.tenantId, t.createdAt),
  ],
);

/* -------------------------------------------------------------------------- */
/* Transactions                                                                */
/* -------------------------------------------------------------------------- */

export const transactions = sqliteTable(
  'transactions',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reference: text('reference').notNull(),
    idempotencyKey: text('idempotency_key'),
    service: text('service').notNull(),
    status: text('status').notNull().default('PENDING'),
    amount: money('amount'),
    costPrice: money('cost_price'),
    providerCost: money('provider_cost'),
    profit: money('profit'),
    network: text('network'),
    recipient: text('recipient').notNull(),
    recipientName: text('recipient_name'),
    meterType: text('meter_type'),
    planCode: text('plan_code'),
    planName: text('plan_name'),
    billerCode: text('biller_code'),
    providerId: text('provider_id').references(() => providers.id),
    providerRef: text('provider_ref'),
    pinProductId: text('pin_product_id'),
    pinItemId: text('pin_item_id'),
    channel: text('channel').notNull().default('WEB'),
    failureReason: text('failure_reason'),
    metaJson: json('meta_json'),
    attemptsCount: integer('attempts_count').notNull().default(0),
    completedAt: ts('completed_at'),
    refundedAt: ts('refunded_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('transactions_reference_uq').on(t.reference),
    uniqueIndex('transactions_idempotency_uq').on(t.tenantId, t.idempotencyKey),
    index('transactions_tenant_created_idx').on(t.tenantId, t.createdAt),
    index('transactions_tenant_status_idx').on(t.tenantId, t.status),
    index('transactions_user_created_idx').on(t.userId, t.createdAt),
    index('transactions_provider_ref_idx').on(t.providerRef),
  ],
);

export const transactionAttempts = sqliteTable(
  'transaction_attempts',
  {
    id: id(),
    tenantId: text('tenant_id').notNull(),
    transactionId: text('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    providerId: text('provider_id')
      .notNull()
      .references(() => providers.id),
    providerRef: text('provider_ref'),
    status: text('status').notNull(),
    httpStatus: integer('http_status'),
    latencyMs: integer('latency_ms').notNull().default(0),
    requestJson: json('request_json'),
    responseJson: json('response_json'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: createdAt(),
  },
  (t) => [
    index('tx_attempts_transaction_idx').on(t.transactionId, t.createdAt),
    index('tx_attempts_provider_idx').on(t.providerId, t.createdAt),
  ],
);

/* -------------------------------------------------------------------------- */
/* Referrals & commissions                                                     */
/* -------------------------------------------------------------------------- */

export const commissionRules = sqliteTable(
  'commission_rules',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    service: text('service'),
    rateBps: integer('rate_bps').notNull().default(100),
    flatAmount: money('flat_amount'),
    minTransaction: money('min_transaction'),
    maxCommission: integer('max_commission', { mode: 'number' }),
    holdHours: integer('hold_hours').notNull().default(0),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('commission_rules_tenant_service_idx').on(t.tenantId, t.service, t.isActive)],
);

export const referrals = sqliteTable(
  'referrals',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    referrerId: text('referrer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    refereeId: text('referee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    status: text('status').notNull().default('PENDING'),
    qualifiedAt: ts('qualified_at'),
    signupIp: text('signup_ip'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('referrals_referee_uq').on(t.refereeId),
    uniqueIndex('referrals_tenant_referrer_referee_uq').on(t.tenantId, t.referrerId, t.refereeId),
    index('referrals_tenant_referrer_idx').on(t.tenantId, t.referrerId, t.status),
  ],
);

export const commissions = sqliteTable(
  'commissions',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    referrerId: text('referrer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referralId: text('referral_id').references(() => referrals.id),
    transactionId: text('transaction_id').references(() => transactions.id),
    amount: money('amount'),
    rateBps: integer('rate_bps').notNull().default(0),
    kind: text('kind').notNull().default('REFERRAL'),
    status: text('status').notNull().default('PENDING'),
    availableAt: ts('available_at'),
    creditedAt: ts('credited_at'),
    metaJson: json('meta_json'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('commissions_tx_referrer_kind_uq').on(t.transactionId, t.referrerId, t.kind),
    index('commissions_tenant_referrer_idx').on(t.tenantId, t.referrerId, t.status),
  ],
);

/* -------------------------------------------------------------------------- */
/* Notifications & support                                                     */
/* -------------------------------------------------------------------------- */

export const notifications = sqliteTable(
  'notifications',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    event: text('event').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    channel: text('channel').notNull().default('IN_APP'),
    status: text('status').notNull().default('QUEUED'),
    /** Stable event+reference key; prevents duplicate sends after a retry. */
    dedupeKey: text('dedupe_key'),
    sentAt: ts('sent_at'),
    readAt: ts('read_at'),
    metadataJson: json('metadata_json'),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_tenant_user_created_idx').on(t.tenantId, t.userId, t.createdAt),
    index('notifications_user_read_idx').on(t.userId, t.readAt),
    index('notifications_channel_status_created_idx').on(t.channel, t.status, t.createdAt),
    uniqueIndex('notifications_dedupe_uq')
      .on(t.tenantId, t.userId, t.channel, t.dedupeKey)
      .where(sql`${t.dedupeKey} IS NOT NULL`),
  ],
);

export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('push_subscriptions_endpoint_uq').on(t.endpoint), index('push_user_idx').on(t.userId)],
);

export const deviceTokens = sqliteTable(
  'device_tokens',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    platform: text('platform').notNull().default('ANDROID'),
    createdAt: createdAt(),
    lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [uniqueIndex('device_tokens_token_uq').on(t.token), index('device_tokens_user_idx').on(t.userId)],
);

export const supportContacts = sqliteTable(
  'support_contacts',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    department: text('department').notNull().default('SUPPORT'),
    name: text('name').notNull(),
    whatsappNumber: text('whatsapp_number').notNull(),
    phone: text('phone'),
    email: text('email'),
    availability: text('availability'),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('support_contacts_tenant_active_idx').on(t.tenantId, t.isActive)],
);

/* -------------------------------------------------------------------------- */
/* WhatsApp                                                                    */
/* -------------------------------------------------------------------------- */

export const whatsappSessions = sqliteTable(
  'whatsapp_sessions',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    waId: text('wa_id').notNull(),
    userId: text('user_id').references(() => users.id),
    state: text('state').notNull().default('NEW'),
    contextJson: json('context_json'),
    lastMessageAt: integer('last_message_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch() * 1000)`),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('whatsapp_sessions_wa_uq').on(t.tenantId, t.waId),
    index('whatsapp_sessions_tenant_last_idx').on(t.tenantId, t.lastMessageAt),
  ],
);

export const whatsappMessages = sqliteTable(
  'whatsapp_messages',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    waId: text('wa_id').notNull(),
    direction: text('direction').notNull(),
    body: text('body').notNull(),
    status: text('status').notNull().default('RECEIVED'),
    messageId: text('message_id'),
    payloadJson: json('payload_json'),
    createdAt: createdAt(),
  },
  (t) => [
    index('whatsapp_messages_tenant_wa_idx').on(t.tenantId, t.waId, t.createdAt),
    // Meta retries webhooks; one row per inbound message id makes the claim
    // atomic so concurrent retries cannot trigger the bot twice.
    uniqueIndex('whatsapp_messages_message_uq')
      .on(t.tenantId, t.messageId)
      .where(sql`${t.messageId} is not null`),
  ],
);

/* -------------------------------------------------------------------------- */
/* Operations                                                                  */
/* -------------------------------------------------------------------------- */

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: id(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    actorId: text('actor_id').references(() => users.id),
    action: text('action').notNull(),
    entity: text('entity'),
    entityId: text('entity_id'),
    metaJson: json('meta_json'),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_logs_tenant_created_idx').on(t.tenantId, t.createdAt),
    index('audit_logs_actor_created_idx').on(t.actorId, t.createdAt),
  ],
);

export const cronLocks = sqliteTable('cron_locks', {
  key: text('key').primaryKey(),
  tenantId: text('tenant_id').references(() => tenants.id),
  lockedAt: createdAt(),
  expiresAt: ts('expires_at').notNull(),
});

export const rateLimitBuckets = sqliteTable(
  'rate_limit_buckets',
  {
    key: text('key').primaryKey(),
    tenantId: text('tenant_id').references(() => tenants.id),
    count: integer('count').notNull().default(0),
    resetAt: ts('reset_at').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [index('rate_limit_reset_idx').on(t.resetAt)],
);
