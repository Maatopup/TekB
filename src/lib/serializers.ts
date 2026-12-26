import type { Tenant, User, Wallet } from './types';

export function publicUser(user: User) {
  return {
    id: user.id,
    tenantId: user.tenantId,
    email: user.email,
    phone: user.phone,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    status: user.status,
    kycStatus: user.kycStatus,
    kycLevel: user.kycLevel,
    referralCode: user.referralCode,
    avatarUrl: user.avatarUrl,
    emailVerifiedAt: user.emailVerifiedAt,
    notifyEmail: user.notifyEmail,
    notifySms: user.notifySms,
    notifyPush: user.notifyPush,
    notifyWhatsapp: user.notifyWhatsapp,
    shippingName: user.shippingName,
    shippingPhone: user.shippingPhone,
    shippingStreet: user.shippingStreet,
    shippingCity: user.shippingCity,
    shippingState: user.shippingState,
    hasTransactionPin: Boolean(user.transactionPinHash),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function publicTenant(tenant: Tenant) {
  return {
    id: tenant.id,
    slug: tenant.slug,
    name: tenant.name,
    legalName: tenant.legalName,
    tagline: tenant.tagline,
    description: tenant.description,
    logoUrl: tenant.logoUrl,
    primaryColor: tenant.primaryColor,
    accentColor: tenant.accentColor,
    supportEmail: tenant.supportEmail,
    supportPhone: tenant.supportPhone,
    whatsappNumber: tenant.whatsappNumber,
    address: tenant.address,
    status: tenant.status,
    apiMode: tenant.apiMode,
    storefrontEnabled: tenant.storefrontEnabled,
    referralEnabled: tenant.referralEnabled,
    whatsappEnabled: tenant.whatsappEnabled,
    kycRequiredForFunding: tenant.kycRequiredForFunding,
    maintenanceMode: tenant.maintenanceMode,
  };
}

export function publicWallet(wallet: Wallet | null | undefined) {
  if (!wallet) return { balance: 0, ledgerBalance: 0, currency: 'NGN' };
  return {
    id: wallet.id,
    balance: wallet.balance,
    ledgerBalance: wallet.ledgerBalance,
    currency: wallet.currency,
    status: wallet.status,
  };
}

export function transactionDto(row: Record<string, unknown>) {
  return {
    ...row,
    metaJson: undefined,
    meta: row.metaJson ?? null,
  };
}
