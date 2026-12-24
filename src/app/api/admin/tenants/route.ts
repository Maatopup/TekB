import { eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import {
  billers,
  commissionRules,
  pinProducts,
  plans,
  providerServices,
  providers,
  supportContacts,
  tenants,
  users,
  wallets,
} from '@/db/schema';
import { requireSuperAdmin } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { tenantSchema } from '@/lib/validation';
import { generateReferralCode, randomString, encryptJson } from '@/lib/crypto';
import { hashPassword } from '@/lib/auth';
import { platformTenants } from '@/lib/services/stats';
import { writeAudit } from '@/lib/audit';
import { invalidateTenantCache } from '@/lib/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  await requireSuperAdmin();
  const rows = await platformTenants();
  return ok({ tenants: rows });
});

export const POST = withApi(async (request) => {
  const auth = await requireSuperAdmin();
  const body = await parseJson(request, tenantSchema);

  const [existing] = await db.select().from(tenants).where(eq(tenants.slug, body.slug)).limit(1);
  if (existing) throw new ApiError(409, 'A tenant with this slug already exists', 'duplicate_slug');
  if (body.domain) {
    const [domainTaken] = await db.select().from(tenants).where(eq(tenants.domain, body.domain)).limit(1);
    if (domainTaken) throw new ApiError(409, 'This domain is already connected to another tenant', 'duplicate_domain');
  }

  const temporaryPassword = `Tk${randomString(10)}!`;
  const passwordHash = await hashPassword(temporaryPassword);

  const created = await withTransaction(async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({
        name: body.name,
        slug: body.slug,
        domain: body.domain || null,
        primaryColor: body.primaryColor ?? '#0F766E',
        accentColor: body.accentColor ?? '#F59E0B',
        supportEmail: body.adminEmail,
        supportPhone: body.adminPhone ?? null,
        status: 'ACTIVE',
        apiMode: 'SANDBOX',
        settingsJson: {
          notifications: {
            'welcome': { email: true, sms: false, push: true, whatsapp: false },
            'kyc.approved': { email: true, sms: true, push: true, whatsapp: true },
            'wallet.funded': { email: true, sms: true, push: true, whatsapp: true },
            'transaction.success': { email: true, sms: false, push: true, whatsapp: true },
            'transaction.failed': { email: true, sms: true, push: true, whatsapp: true },
          },
          storefront: { heroTitle: `Welcome to ${body.name}`, heroSubtitle: 'Instant VTU services at the best rates.' },
        },
      })
      .returning();

    const [admin] = await tx
      .insert(users)
      .values({
        tenantId: tenant.id,
        email: body.adminEmail,
        phone: body.adminPhone ?? '08000000000',
        passwordHash,
        firstName: body.adminFirstName,
        lastName: body.adminLastName,
        role: 'ADMIN',
        emailVerifiedAt: new Date(),
        kycStatus: 'VERIFIED',
        kycLevel: 1,
        referralCode: generateReferralCode(body.adminFirstName),
      })
      .returning();

    await tx.insert(wallets).values({ tenantId: tenant.id, userId: admin.id, balance: 0, ledgerBalance: 0 });

    // Clone the platform catalogue so the new brand launches with a full menu.
    const [platform] = await tx.select().from(tenants).where(eq(tenants.isPlatform, true)).limit(1);
    const sourceTenantId = platform?.id ?? auth.tenant.id;

    const [sandboxProvider] = await tx
      .insert(providers)
      .values({
        tenantId: tenant.id,
        name: 'Sandbox Simulator',
        slug: 'sandbox',
        adapterKey: 'mock',
        kind: 'VTU',
        // Retired simulator: kept only so cloned catalogue rows have a
        // provider id. It is hidden from the providers screen and never routes.
        status: 'DISABLED',
        isPrimary: false,
        configJson: { timeoutMs: 5000 },
      })
      .returning();

    for (const service of ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN']) {
      await tx.insert(providerServices).values({
        tenantId: tenant.id,
        providerId: sandboxProvider.id,
        service,
        enabled: false,
        priority: 10,
        fallbackOrder: 10,
      });
    }

    await tx.insert(providers).values({
      tenantId: tenant.id,
      name: 'PayVessel',
      slug: 'payvessel',
      adapterKey: 'payvessel',
      kind: 'PAYMENT',
      status: 'ACTIVE',
      baseUrl: 'https://api.payvessel.com',
      credentialsEncrypted: encryptJson({ apiKey: '', apiSecret: '', businessId: '', webhookSecret: '' }),
      configJson: { bankCodes: ['120001'], accountType: 'STATIC' },
    });

    const sourcePlans = await tx.select().from(plans).where(eq(plans.tenantId, sourceTenantId));
    for (const plan of sourcePlans) {
      await tx.insert(plans).values({
        tenantId: tenant.id,
        service: plan.service,
        network: plan.network,
        code: plan.code,
        name: plan.name,
        size: plan.size,
        validity: plan.validity,
        price: plan.price,
        costPrice: plan.costPrice,
        providerCodesJson: { [sandboxProvider.id]: plan.code },
        sortOrder: plan.sortOrder,
        isActive: true,
      });
    }

    const sourceBillers = await tx.select().from(billers).where(eq(billers.tenantId, sourceTenantId));
    for (const biller of sourceBillers) {
      await tx.insert(billers).values({
        tenantId: tenant.id,
        service: biller.service,
        code: biller.code,
        name: biller.name,
        shortName: biller.shortName,
        requiresValidation: biller.requiresValidation,
        meterTypesJson: biller.meterTypesJson,
        providerCodesJson: { [sandboxProvider.id]: biller.code },
        sortOrder: biller.sortOrder,
        isActive: true,
      });
    }

    const sourcePins = await tx.select().from(pinProducts).where(eq(pinProducts.tenantId, sourceTenantId));
    for (const product of sourcePins) {
      await tx.insert(pinProducts).values({
        tenantId: tenant.id,
        service: product.service,
        providerKind: product.providerKind,
        code: product.code,
        name: product.name,
        description: product.description,
        faceValue: product.faceValue,
        price: product.price,
        costPrice: product.costPrice,
        source: product.source === 'API' ? 'API' : 'MANUAL',
        providerId: product.source === 'API' ? sandboxProvider.id : null,
        lowStockThreshold: product.lowStockThreshold,
        isActive: true,
      });
    }

    await tx.insert(commissionRules).values({
      tenantId: tenant.id,
      name: 'Default referral commission',
      service: null,
      rateBps: 200,
      isActive: true,
    });

    await tx.insert(supportContacts).values({
      tenantId: tenant.id,
      label: 'Customer Support',
      department: 'SUPPORT',
      name: body.name,
      whatsappNumber: (body.adminPhone ?? '08000000000').replace(/^0/, '234'),
      email: body.adminEmail,
      isPrimary: true,
    });

    return { tenant, admin };
  });

  invalidateTenantCache();
  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.tenant.created',
    entity: 'tenant',
    entityId: created.tenant.id,
    meta: { slug: body.slug },
    ip: requestIp(request),
  });

  return ok(
    {
      tenant: created.tenant,
      admin: { id: created.admin.id, email: created.admin.email, temporaryPassword },
    },
    { status: 201 },
  );
});
