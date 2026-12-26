/**
 * Demo seed for TekB VTU SaaS.
 * Creates two isolated tenants with staff, customers, catalogue, providers,
 * PIN inventory, wallet history, referrals and storefront data.
 *
 *   npm run db:seed
 *
 * Demo logins (password shown once here, documented in README):
 *   Platform super admin : platform@tekb.ng / Admin@12345
 *   Tenant admin         : admin@tekb.ng    / Admin@12345
 *   Staff                : support@tekb.ng  / Admin@12345
 *   Customer             : demo@tekb.ng     / Demo@12345
 *   Second tenant admin  : admin@swiftlink.ng / Admin@12345
 */
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { runMigrationsSync } from '../src/db/migrate-sync';
import { openSqlite } from '../src/db/sqlite';
import { withTransaction, db, closeDatabase } from '../src/db';
import * as schema from '../src/db/schema';
import { encrypt } from '../src/lib/crypto';
import { defaultProviderConfig } from '../src/lib/providers/presets';

try {
  process.loadEnvFile?.('.env');
} catch (error) {
  // .env is optional when the host already injects the environment.
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const DB_URL = (process.env.DATABASE_URL ?? 'file:./data/tekb.db').replace(/^file:/, '');
const DB_FILE = path.isAbsolute(DB_URL) ? DB_URL : path.join(process.cwd(), DB_URL);
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const conn = openSqlite(DB_FILE);
conn.pragma('journal_mode = WAL');
conn.pragma('foreign_keys = ON');
conn.pragma('busy_timeout = 15000');
runMigrationsSync(conn);

const TABLES = [
  'rate_limit_buckets',
  'cron_locks',
  'audit_logs',
  'whatsapp_messages',
  'whatsapp_sessions',
  'support_contacts',
  'push_subscriptions',
  'device_tokens',
  'notifications',
  'commissions',
  'referrals',
  'commission_rules',
  'transaction_attempts',
  'transactions',
  'storefront_orders',
  'storefront_categories',
  'storefront_items',
  'pin_items',
  'pin_batches',
  'pin_products',
  'billers',
  'plans',
  'webhook_events',
  'provider_health_logs',
  'provider_services',
  'providers',
  'payments',
  'reserved_accounts',
  'wallet_ledger',
  'wallets',
  'api_keys',
  'sessions',
  'email_verification_tokens',
  'kyc_submissions',
  'users',
  'tenants',
];

conn.exec('PRAGMA foreign_keys = OFF;');
for (const table of TABLES) conn.exec(`DELETE FROM ${table};`);
conn.exec('PRAGMA foreign_keys = ON;');
conn.close();

const now = new Date();
const daysAgo = (n: number, hours = 0) =>
  new Date(now.getTime() - n * 86_400_000 - hours * 3_600_000);
const naira = (n: number) => Math.round(n * 100);

const NOTIFICATION_SETTINGS = {
  'welcome': { email: true, sms: false, push: true, whatsapp: false },
  'kyc.submitted': { email: true, sms: false, push: true, whatsapp: false },
  'kyc.approved': { email: true, sms: true, push: true, whatsapp: true },
  'kyc.rejected': { email: true, sms: false, push: true, whatsapp: true },
  'wallet.funded': { email: true, sms: true, push: true, whatsapp: true },
  'transaction.success': { email: true, sms: false, push: true, whatsapp: true },
  'transaction.failed': { email: true, sms: true, push: true, whatsapp: true },
  'transaction.pending': { email: true, sms: false, push: true, whatsapp: true },
  'referral.signup': { email: true, sms: false, push: true, whatsapp: false },
  'referral.qualified': { email: true, sms: false, push: true, whatsapp: false },
  'commission.earned': { email: true, sms: false, push: true, whatsapp: false },
  'inventory.low_stock': { email: true, sms: false, push: false, whatsapp: false },
};

async function main() {
  const passwordAdmin = await bcrypt.hash('Admin@12345', 10);
  const passwordDemo = await bcrypt.hash('Demo@12345', 10);

  await withTransaction(async (tx) => {
    /* ------------------------------- Tenants ------------------------------ */
    await tx.insert(schema.tenants).values([
      {
        id: 'tn_tekb',
        slug: 'tekb',
        name: 'TekB',
        legalName: 'TekB Digital Services Ltd',
        status: 'ACTIVE',
        isPlatform: true,
        tagline: 'Data, airtime, bills & PINs — delivered in seconds.',
        description:
          'Nigeria’s friendliest VTU platform. Buy affordable data, top up airtime, pay electricity and cable bills, and get instant recharge or exam PINs — all from one wallet.',
        primaryColor: '#0F766E',
        accentColor: '#F59E0B',
        supportEmail: 'support@tekb.ng',
        supportPhone: '08031234567',
        whatsappNumber: '2348031234567',
        address: '18 Adeola Odeku Street, Victoria Island, Lagos',
        apiMode: 'SANDBOX',
        kycRequiredForFunding: true,
        storefrontEnabled: true,
        referralEnabled: true,
        whatsappEnabled: true,
        settingsJson: {
          notifications: NOTIFICATION_SETTINGS,
          fees: { minFunding: 10000, maxFunding: 100000000 },
          limits: { singleTransaction: 50000000, dailySpend: 200000000 },
          whatsapp: {
            welcome:
              'Welcome to TekB on WhatsApp 👋\nBuy data, airtime, pay bills and get PINs with your TekB wallet.',
            menu:
              'Reply with a number:\n1️⃣ Buy data\n2️⃣ Buy airtime\n3️⃣ Wallet balance\n4️⃣ Recent transactions\n5️⃣ Support\n\n0️⃣ Cancel',
            sessionMinutes: 20,
          },
          storefront: {
            heroTitle: 'Instant data, airtime & bills. No stories.',
            heroSubtitle:
              'Fund your wallet once and enjoy instant delivery across MTN, Glo, Airtel and 9mobile — plus electricity, cable TV and exam PINs.',
            announcement: '🎉 Refer a friend and earn 2% commission on every transaction they make.',
          },
          seo: {
            title: 'TekB — Buy Data, Airtime, Pay Bills & Get PINs Instantly',
            description:
              'Cheap data bundles, instant airtime, electricity tokens, cable TV renewals, WAEC/NECO PINs and more.',
          },
        },
      },
      {
        id: 'tn_swift',
        slug: 'swiftlink',
        name: 'SwiftLink',
        legalName: 'SwiftLink Telecoms Ltd',
        status: 'ACTIVE',
        isPlatform: false,
        tagline: 'Fast VTU for resellers and agents.',
        description:
          'A white-label VTU storefront powered by the TekB SaaS platform. Independent wallet, users and API routing.',
        primaryColor: '#4338CA',
        accentColor: '#06B6D4',
        supportEmail: 'help@swiftlink.ng',
        supportPhone: '08099887766',
        whatsappNumber: '2348099887766',
        address: '9 Ogunlana Drive, Surulere, Lagos',
        apiMode: 'SANDBOX',
        settingsJson: {
          notifications: NOTIFICATION_SETTINGS,
          fees: { minFunding: 10000 },
          limits: { singleTransaction: 50000000, dailySpend: 200000000 },
          storefront: {
            heroTitle: 'Reseller pricing. Instant delivery.',
            heroSubtitle: 'Powered by SwiftLink — your data, airtime and bill payments in one wallet.',
          },
        },
      },
    ]);

    /* -------------------------------- Users ------------------------------- */
    await tx.insert(schema.users).values([
      {
        id: 'usr_platform',
        tenantId: 'tn_tekb',
        email: 'platform@tekb.ng',
        phone: '08030000001',
        passwordHash: passwordAdmin,
        firstName: 'Platform',
        lastName: 'Owner',
        role: 'SUPER_ADMIN',
        emailVerifiedAt: daysAgo(90),
        kycStatus: 'VERIFIED',
        kycLevel: 1,
        referralCode: 'PLATFORM01',
      },
      {
        id: 'usr_admin',
        tenantId: 'tn_tekb',
        email: 'admin@tekb.ng',
        phone: '08030000002',
        passwordHash: passwordAdmin,
        firstName: 'Bilkisu',
        lastName: 'Yusuf',
        role: 'ADMIN',
        emailVerifiedAt: daysAgo(85),
        kycStatus: 'VERIFIED',
        kycLevel: 1,
        referralCode: 'BILKISU01',
      },
      {
        id: 'usr_staff',
        tenantId: 'tn_tekb',
        email: 'support@tekb.ng',
        phone: '08030000003',
        passwordHash: passwordAdmin,
        firstName: 'Emeka',
        lastName: 'Obi',
        role: 'STAFF',
        emailVerifiedAt: daysAgo(80),
        kycStatus: 'VERIFIED',
        referralCode: 'EMEKA001',
      },
      {
        id: 'usr_demo',
        tenantId: 'tn_tekb',
        email: 'demo@tekb.ng',
        phone: '08031234567',
        passwordHash: passwordDemo,
        firstName: 'Adaeze',
        lastName: 'Okafor',
        role: 'USER',
        emailVerifiedAt: daysAgo(60),
        phoneVerifiedAt: daysAgo(60),
        kycStatus: 'VERIFIED',
        kycLevel: 1,
        referralCode: 'ADAEZE01',
        notifyWhatsapp: true,
      },
      {
        id: 'usr_tunde',
        tenantId: 'tn_tekb',
        email: 'tunde@example.com',
        phone: '08035550001',
        passwordHash: passwordDemo,
        firstName: 'Tunde',
        lastName: 'Bakare',
        role: 'USER',
        emailVerifiedAt: daysAgo(21),
        kycStatus: 'UNVERIFIED',
        referralCode: 'TUNDE001',
        referredById: 'usr_demo',
      },
      {
        id: 'usr_amina',
        tenantId: 'tn_tekb',
        email: 'amina@example.com',
        phone: '08035550002',
        passwordHash: passwordDemo,
        firstName: 'Amina',
        lastName: 'Sule',
        role: 'USER',
        emailVerifiedAt: daysAgo(3),
        kycStatus: 'PENDING',
        kycLevel: 1,
        referralCode: 'AMINA001',
      },
      {
        id: 'usr_swift_admin',
        tenantId: 'tn_swift',
        email: 'admin@swiftlink.ng',
        phone: '08099887766',
        passwordHash: passwordAdmin,
        firstName: 'Chuka',
        lastName: 'Nwosu',
        role: 'ADMIN',
        emailVerifiedAt: daysAgo(30),
        kycStatus: 'VERIFIED',
        kycLevel: 1,
        referralCode: 'CHUKA001',
      },
      {
        id: 'usr_swift_user',
        tenantId: 'tn_swift',
        email: 'user@swiftlink.ng',
        phone: '08099887700',
        passwordHash: passwordDemo,
        firstName: 'Grace',
        lastName: 'Peter',
        role: 'USER',
        emailVerifiedAt: daysAgo(10),
        kycStatus: 'UNVERIFIED',
        referralCode: 'GRACE001',
      },
    ]);

    /* ------------------------------- Wallets ------------------------------ */
    for (const userId of [
      'usr_platform',
      'usr_admin',
      'usr_staff',
      'usr_demo',
      'usr_tunde',
      'usr_amina',
      'usr_swift_admin',
      'usr_swift_user',
    ]) {
      const tenantId = userId.startsWith('usr_swift') ? 'tn_swift' : 'tn_tekb';
      await tx.insert(schema.wallets).values({ tenantId, userId, balance: 0, ledgerBalance: 0 });
    }

    /* ---------------------------- KYC records ----------------------------- */
    await tx.insert(schema.kycSubmissions).values([
      {
        id: 'kyc_demo',
        tenantId: 'tn_tekb',
        userId: 'usr_demo',
        idType: 'BVN',
        idNumberEncrypted: encrypt('22245678901'),
        idNumberMasked: '********901',
        fullName: 'ADAEZE OKAFOR',
        status: 'VERIFIED',
        provider: 'MANUAL',
        reviewedById: 'usr_admin',
        verifiedAt: daysAgo(58),
        createdAt: daysAgo(60),
      },
      {
        id: 'kyc_amina',
        tenantId: 'tn_tekb',
        userId: 'usr_amina',
        idType: 'NIN',
        idNumberEncrypted: encrypt('12345678901'),
        idNumberMasked: '********901',
        fullName: 'AMINA SULE',
        status: 'PENDING',
        provider: 'MANUAL',
        createdAt: daysAgo(1, 3),
      },
    ]);

    /* ------------------------- Reserved account --------------------------- */
    await tx.insert(schema.reservedAccounts).values({
      id: 'ra_demo',
      tenantId: 'tn_tekb',
      userId: 'usr_demo',
      provider: 'PAYVESSEL',
      bankName: '9PSB (Sandbox)',
      bankCode: '120001',
      accountNumber: '9012345678',
      accountName: 'ADAEZE OKAFOR',
      accountType: 'STATIC',
      trackingReference: 'PVA-SANDBOX-DEMO',
      status: 'ACTIVE',
      rawJson: { simulated: true, note: 'Sandbox account — add live PayVessel keys to go live.' },
      createdAt: daysAgo(58),
    });

    /* ------------------------------ Providers ----------------------------- */
    const mockAId = 'prv_mock_a';
    const mockBId = 'prv_mock_b';

    await tx.insert(schema.providers).values([
      {
        id: mockAId,
        tenantId: 'tn_tekb',
        name: 'Sandbox Hub A',
        slug: 'sandbox-hub-a',
        adapterKey: 'mock',
        kind: 'VTU',
        // Retired simulator. Kept for the demo catalogue's provider ids only.
        status: 'DISABLED',
        isPrimary: false,
        healthStatus: 'HEALTHY',
        successCount: 1284,
        failureCount: 41,
        avgLatencyMs: 212,
        configJson: { timeoutMs: 5000 },
        secretsLastFour: null,
      },
      {
        id: mockBId,
        tenantId: 'tn_tekb',
        name: 'Sandbox Hub B',
        slug: 'sandbox-hub-b',
        adapterKey: 'mock',
        kind: 'VTU',
        status: 'DISABLED',
        healthStatus: 'HEALTHY',
        successCount: 904,
        failureCount: 28,
        avgLatencyMs: 268,
        configJson: { timeoutMs: 5000 },
      },
      {
        id: 'prv_tekbhub',
        tenantId: 'tn_tekb',
        name: 'TekB Hub',
        slug: 'tekbhub',
        adapterKey: 'tekbhub',
        kind: 'VTU',
        status: 'DISABLED',
        baseUrl: 'https://tekbhub.com',
        configJson: defaultProviderConfig('tekbhub'),
        healthStatus: 'UNKNOWN',
      },
      {
        id: 'prv_maatopup',
        tenantId: 'tn_tekb',
        name: 'Maatopup',
        slug: 'maatopup',
        adapterKey: 'maatopup',
        kind: 'VTU',
        status: 'DISABLED',
        baseUrl: 'https://maatopup.com',
        configJson: defaultProviderConfig('maatopup'),
        healthStatus: 'UNKNOWN',
      },
      {
        id: 'prv_quicklysim',
        tenantId: 'tn_tekb',
        name: 'QuicklySIM',
        slug: 'quicklysim',
        adapterKey: 'quicklysim',
        kind: 'VTU',
        status: 'DISABLED',
        baseUrl: 'https://quicklysim.com',
        configJson: defaultProviderConfig('quicklysim'),
        healthStatus: 'UNKNOWN',
      },
      {
        id: 'prv_payvessel',
        tenantId: 'tn_tekb',
        name: 'PayVessel',
        slug: 'payvessel',
        adapterKey: 'payvessel',
        kind: 'PAYMENT',
        status: 'ACTIVE',
        baseUrl: 'https://api.payvessel.com',
        credentialsEncrypted: encrypt(
          JSON.stringify({ apiKey: '', apiSecret: '', businessId: '', webhookSecret: '' }),
        ),
        configJson: { bankCodes: ['120001'], accountType: 'STATIC', amountUnit: 'naira' },
        healthStatus: 'HEALTHY',
      },
      {
        id: 'prv_whatsapp',
        tenantId: 'tn_tekb',
        name: 'WhatsApp Cloud API',
        slug: 'whatsapp-cloud',
        adapterKey: 'whatsapp',
        kind: 'MESSAGING',
        status: 'DISABLED',
        credentialsEncrypted: encrypt(JSON.stringify({ verifyToken: 'tekb-whatsapp-verify' })),
        configJson: { phoneNumberId: '', businessAccountId: '' },
      },
      {
        id: 'prv_swift_mock',
        tenantId: 'tn_swift',
        name: 'SwiftLink Hub',
        slug: 'swiftlink-hub',
        adapterKey: 'mock',
        kind: 'VTU',
        status: 'DISABLED',
        isPrimary: false,
        healthStatus: 'HEALTHY',
        configJson: { timeoutMs: 5000 },
      },
      {
        id: 'prv_swift_payvessel',
        tenantId: 'tn_swift',
        name: 'PayVessel',
        slug: 'payvessel',
        adapterKey: 'payvessel',
        kind: 'PAYMENT',
        status: 'ACTIVE',
        baseUrl: 'https://api.payvessel.com',
        credentialsEncrypted: encrypt(
          JSON.stringify({ apiKey: '', apiSecret: '', businessId: '', webhookSecret: '' }),
        ),
        configJson: { bankCodes: ['120001'], accountType: 'STATIC' },
      },
    ]);

    const vtuServices = [
      'DATA',
      'AIRTIME',
      'ELECTRICITY',
      'CABLE',
      'RECHARGE_PIN',
      'EXAM_PIN',
    ] as const;

    for (const provider of [
      { id: mockAId, tenantId: 'tn_tekb', priority: 10 },
      { id: mockBId, tenantId: 'tn_tekb', priority: 20 },
      { id: 'prv_tekbhub', tenantId: 'tn_tekb', priority: 30 },
      { id: 'prv_maatopup', tenantId: 'tn_tekb', priority: 40 },
      { id: 'prv_quicklysim', tenantId: 'tn_tekb', priority: 50 },
      { id: 'prv_swift_mock', tenantId: 'tn_swift', priority: 10 },
    ]) {
      for (const service of vtuServices) {
        if (provider.id === 'prv_quicklysim' && !['DATA', 'AIRTIME'].includes(service)) continue;
        await tx.insert(schema.providerServices).values({
          tenantId: provider.tenantId,
          providerId: provider.id,
          service,
          enabled: !provider.id.includes('mock'),
          priority: provider.priority,
          fallbackOrder: provider.priority,
        });
      }
    }

    /* -------------------------------- Plans ------------------------------- */
    const dataTiers: Record<string, Array<[string, string, number, number]>> = {
      MTN: [
        ['500MB', '500MB · 30 days', 350, 315],
        ['1GB', '1GB · 30 days', 700, 630],
        ['1.5GB', '1.5GB · 30 days', 1000, 900],
        ['2GB', '2GB · 30 days', 1200, 1080],
        ['3GB', '3GB · 30 days', 1500, 1350],
        ['5GB', '5GB · 30 days', 2500, 2250],
        ['10GB', '10GB · 30 days', 4500, 4050],
      ],
      GLO: [
        ['500MB', '500MB · 30 days', 300, 270],
        ['1GB', '1GB · 30 days', 600, 540],
        ['2GB', '2GB · 30 days', 1100, 990],
        ['3GB', '3GB · 30 days', 1450, 1305],
        ['5GB', '5GB · 30 days', 2300, 2070],
        ['10GB', '10GB · 30 days', 4200, 3780],
      ],
      AIRTEL: [
        ['500MB', '500MB · 30 days', 350, 315],
        ['1GB', '1GB · 30 days', 700, 630],
        ['2GB', '2GB · 30 days', 1200, 1080],
        ['3GB', '3GB · 30 days', 1500, 1350],
        ['5GB', '5GB · 30 days', 2450, 2205],
        ['10GB', '10GB · 30 days', 4400, 3960],
      ],
      '9MOBILE': [
        ['500MB', '500MB · 30 days', 300, 270],
        ['1GB', '1GB · 30 days', 600, 540],
        ['2GB', '2GB · 30 days', 1100, 990],
        ['3GB', '3GB · 30 days', 1400, 1260],
        ['5GB', '5GB · 30 days', 2300, 2070],
        ['10GB', '10GB · 30 days', 4200, 3780],
      ],
    };

    let planOrder = 0;
    for (const [network, tiers] of Object.entries(dataTiers)) {
      for (const [size, validity, price, cost] of tiers) {
        planOrder += 1;
        const code = `${network.replace('9', '9M')}-${size.replace('.', '')}`.toUpperCase();
        await tx.insert(schema.plans).values({
          tenantId: 'tn_tekb',
          service: 'DATA',
          network,
          code,
          name: `${network} ${size}`,
          size,
          validity,
          price: naira(price),
          costPrice: naira(cost),
          providerCodesJson: { [mockAId]: code, [mockBId]: code },
          sortOrder: planOrder,
        });
        if (['MTN', 'GLO', 'AIRTEL'].includes(network) && ['500MB', '1GB', '2GB', '5GB'].includes(size)) {
          await tx.insert(schema.plans).values({
            tenantId: 'tn_swift',
            service: 'DATA',
            network,
            code,
            name: `${network} ${size}`,
            size,
            validity,
            price: naira(price + 20),
            costPrice: naira(cost),
            providerCodesJson: { prv_swift_mock: code },
            sortOrder: planOrder,
          });
        }
      }
    }

    /* ------------------------------- Billers ------------------------------ */
    const electricityBillers = [
      ['IKEDC', 'Ikeja Electric', 'IKEDC'],
      ['EKEDC', 'Eko Electricity', 'EKEDC'],
      ['AEDC', 'Abuja Electricity', 'AEDC'],
      ['PHED', 'Port Harcourt Electric', 'PHED'],
      ['KEDCO', 'Kano Electricity', 'KEDCO'],
      ['JED', 'Jos Electricity', 'JED'],
    ];
    let billerOrder = 0;
    for (const [code, name] of electricityBillers) {
      billerOrder += 1;
      for (const tenantId of ['tn_tekb', 'tn_swift']) {
        await tx.insert(schema.billers).values({
          tenantId,
          service: 'ELECTRICITY',
          code,
          name,
          shortName: code,
          providerCodesJson:
            tenantId === 'tn_tekb' ? { [mockAId]: code, [mockBId]: code } : { prv_swift_mock: code },
          meterTypesJson: ['PREPAID', 'POSTPAID'],
          sortOrder: billerOrder,
        });
      }
    }

    const cableBillers = [
      ['DSTV', 'DSTV', 'DSTV'],
      ['GOTV', 'GOtv', 'GOTV'],
      ['STARTIMES', 'StarTimes', 'STARTIMES'],
    ];
    for (const [code, name] of cableBillers) {
      for (const tenantId of ['tn_tekb', 'tn_swift']) {
        await tx.insert(schema.billers).values({
          tenantId,
          service: 'CABLE',
          code,
          name,
          shortName: name,
          providerCodesJson:
            tenantId === 'tn_tekb' ? { [mockAId]: code, [mockBId]: code } : { prv_swift_mock: code },
          meterTypesJson: ['SMARTCARD'],
          configJson: { smartcardLabel: 'Smartcard / IUC number' },
        });
      }
    }

    const cablePackages = [
      ['DSTV', 'DSTV-PADI', 'DSTV Padi', 4400, 4000, '1 month'],
      ['DSTV', 'DSTV-YANGA', 'DSTV Yanga', 6000, 5400, '1 month'],
      ['DSTV', 'DSTV-CONFAM', 'DSTV Confam', 11000, 10000, '1 month'],
      ['DSTV', 'DSTV-COMPACT', 'DSTV Compact', 19000, 17500, '1 month'],
      ['DSTV', 'DSTV-PREMIUM', 'DSTV Premium', 44500, 42000, '1 month'],
      ['GOTV', 'GOTV-SMALLIE', 'GOtv Smallie', 1900, 1700, '1 month'],
      ['GOTV', 'GOTV-JINJA', 'GOtv Jinja', 3900, 3500, '1 month'],
      ['GOTV', 'GOTV-JOLLI', 'GOtv Jolli', 5800, 5300, '1 month'],
      ['GOTV', 'GOTV-MAX', 'GOtv Max', 8500, 7800, '1 month'],
      ['STARTIMES', 'STARTIMES-NOVA', 'StarTimes Nova', 2100, 1900, '1 month'],
      ['STARTIMES', 'STARTIMES-BASIC', 'StarTimes Basic', 4300, 3900, '1 month'],
    ];
    let cableOrder = 0;
    for (const [network, code, name, price, cost, validity] of cablePackages as Array<
      [string, string, string, number, number, string]
    >) {
      cableOrder += 1;
      await tx.insert(schema.plans).values({
        tenantId: 'tn_tekb',
        service: 'CABLE',
        network,
        code,
        name,
        validity,
        price: naira(price),
        costPrice: naira(cost),
        providerCodesJson: { [mockAId]: code, [mockBId]: code },
        sortOrder: cableOrder,
      });
    }

    /* ----------------------------- PIN products --------------------------- */
    const pinProductRows: Array<{
      id: string;
      code: string;
      service: 'RECHARGE_PIN' | 'EXAM_PIN';
      providerKind: string;
      name: string;
      face: number;
      price: number;
      cost: number;
      source: 'MANUAL' | 'API';
    }> = [
      { id: 'pp_mtn_100', code: 'MTN-PIN-100', service: 'RECHARGE_PIN', providerKind: 'MTN', name: 'MTN ₦100 Recharge PIN', face: 100, price: 97, cost: 94, source: 'MANUAL' },
      { id: 'pp_mtn_200', code: 'MTN-PIN-200', service: 'RECHARGE_PIN', providerKind: 'MTN', name: 'MTN ₦200 Recharge PIN', face: 200, price: 194, cost: 188, source: 'MANUAL' },
      { id: 'pp_mtn_500', code: 'MTN-PIN-500', service: 'RECHARGE_PIN', providerKind: 'MTN', name: 'MTN ₦500 Recharge PIN', face: 500, price: 485, cost: 470, source: 'MANUAL' },
      { id: 'pp_airtel_100', code: 'AIRTEL-PIN-100', service: 'RECHARGE_PIN', providerKind: 'AIRTEL', name: 'Airtel ₦100 Recharge PIN', face: 100, price: 97, cost: 94, source: 'MANUAL' },
      { id: 'pp_glo_100', code: 'GLO-PIN-100', service: 'RECHARGE_PIN', providerKind: 'GLO', name: 'Glo ₦100 Recharge PIN', face: 100, price: 96, cost: 92, source: 'MANUAL' },
      { id: 'pp_waec', code: 'WAEC-PIN', service: 'EXAM_PIN', providerKind: 'WAEC', name: 'WAEC Result Checker PIN', face: 3500, price: 3400, cost: 3200, source: 'MANUAL' },
      { id: 'pp_neco', code: 'NECO-PIN', service: 'EXAM_PIN', providerKind: 'NECO', name: 'NECO Result Checker PIN', face: 1500, price: 1400, cost: 1300, source: 'MANUAL' },
      { id: 'pp_nabteb', code: 'NABTEB-PIN', service: 'EXAM_PIN', providerKind: 'NABTEB', name: 'NABTEB Result Checker PIN', face: 1200, price: 1150, cost: 1050, source: 'MANUAL' },
      { id: 'pp_waec_api', code: 'WAEC-PIN-API', service: 'EXAM_PIN', providerKind: 'WAEC', name: 'WAEC PIN (instant API)', face: 3500, price: 3550, cost: 3300, source: 'API' },
    ];

    for (const [index, product] of pinProductRows.entries()) {
      await tx.insert(schema.pinProducts).values({
        id: product.id,
        tenantId: 'tn_tekb',
        service: product.service,
        providerKind: product.providerKind,
        code: product.code,
        name: product.name,
        description:
          product.service === 'EXAM_PIN'
            ? 'Delivered instantly. Each PIN is valid for one result-checker use.'
            : 'Scratch-free recharge PIN delivered instantly to your dashboard and email.',
        faceValue: naira(product.face),
        price: naira(product.price),
        costPrice: naira(product.cost),
        source: product.source,
        providerId: product.source === 'API' ? mockAId : null,
        lowStockThreshold: product.service === 'EXAM_PIN' ? 3 : 10,
        sortOrder: index,
      });
    }

    let pinCounter = 1000;
    for (const product of pinProductRows.filter((p) => p.source === 'MANUAL')) {
      const quantity = product.service === 'EXAM_PIN' ? 8 : 25;
      const [batch] = await tx
        .insert(schema.pinBatches)
        .values({
          tenantId: 'tn_tekb',
          productId: product.id,
          source: 'MANUAL_UPLOAD',
          fileName: `${product.code.toLowerCase()}-seed.csv`,
          quantity,
          unitCost: naira(product.cost),
          notes: 'Seed inventory',
          createdById: 'usr_admin',
          createdAt: daysAgo(12),
        })
        .returning();

      for (let i = 0; i < quantity; i += 1) {
        pinCounter += 1;
        const pin = `${String(1000 + pinCounter).slice(-4)}-${String(2000 + pinCounter * 3).slice(-4)}-${String(3000 + pinCounter * 7).slice(-4)}-${String(4000 + pinCounter * 11).slice(-4)}`;
        await tx.insert(schema.pinItems).values({
          tenantId: 'tn_tekb',
          productId: product.id,
          batchId: batch.id,
          serial: `${product.providerKind.replace('MOBILE', '')}-SN-${pinCounter}`,
          pinEncrypted: encrypt(pin),
          value: naira(product.face),
          status: 'AVAILABLE',
          createdAt: daysAgo(12),
        });
      }
    }

    /* --------------------------- Commission rules ------------------------- */
    await tx.insert(schema.commissionRules).values([
      {
        tenantId: 'tn_tekb',
        name: 'Default referral commission',
        service: null,
        rateBps: 200,
        minTransaction: naira(100),
        isActive: true,
      },
      {
        tenantId: 'tn_tekb',
        name: 'Airtime referral commission',
        service: 'AIRTIME',
        rateBps: 100,
        minTransaction: naira(100),
        isActive: true,
      },
      {
        tenantId: 'tn_swift',
        name: 'SwiftLink referral (1.5%)',
        service: null,
        rateBps: 150,
        isActive: true,
      },
    ]);

    await tx.insert(schema.referrals).values({
      id: 'ref_tunde',
      tenantId: 'tn_tekb',
      referrerId: 'usr_demo',
      refereeId: 'usr_tunde',
      code: 'ADAEZE01',
      status: 'QUALIFIED',
      qualifiedAt: daysAgo(18),
      createdAt: daysAgo(21),
    });

    /* --------------------------- Support contacts ------------------------- */
    await tx.insert(schema.supportContacts).values([
      {
        tenantId: 'tn_tekb',
        label: 'Customer Support',
        department: 'SUPPORT',
        name: 'TekB Support Desk',
        whatsappNumber: '2348031234567',
        phone: '08031234567',
        email: 'support@tekb.ng',
        availability: 'Mon–Sat, 8am–9pm WAT',
        isPrimary: true,
        sortOrder: 1,
      },
      {
        tenantId: 'tn_tekb',
        label: 'Billing & Refunds',
        department: 'BILLING',
        name: 'Bilkisu Yusuf',
        whatsappNumber: '2348030000002',
        phone: '08030000002',
        email: 'billing@tekb.ng',
        availability: 'Mon–Fri, 9am–5pm WAT',
        sortOrder: 2,
      },
      {
        tenantId: 'tn_swift',
        label: 'SwiftLink Support',
        department: 'SUPPORT',
        name: 'SwiftLink Helpdesk',
        whatsappNumber: '2348099887766',
        email: 'help@swiftlink.ng',
        isPrimary: true,
        sortOrder: 1,
      },
    ]);

    /* -------------------------- Storefront categories --------------------- */
    await tx.insert(schema.storefrontCategories).values([
      { tenantId: 'tn_tekb', name: 'DATA', slug: 'data', sortOrder: 10 },
      { tenantId: 'tn_tekb', name: 'CABLE', slug: 'cable', sortOrder: 20 },
      { tenantId: 'tn_swift', name: 'DATA', slug: 'data', sortOrder: 10 },
      { tenantId: 'tn_swift', name: 'CABLE', slug: 'cable', sortOrder: 20 },
    ]);

    /* ---------------------------- Storefront items ------------------------ */
    await tx.insert(schema.storefrontItems).values([
      {
        tenantId: 'tn_tekb',
        slug: 'mtn-1gb-special',
        title: 'MTN 1GB — 30 days',
        description: 'Everyday value bundle for browsing, music and socials.',
        category: 'DATA',
        price: naira(700),
        compareAtPrice: naira(800),
        badge: 'Best seller',
        planCode: 'MTN-1GB',
        sortOrder: 1,
      },
      {
        tenantId: 'tn_tekb',
        slug: 'mtn-10gb-big',
        title: 'MTN 10GB — 30 days',
        description: 'Big data for streaming, downloads and remote work.',
        category: 'DATA',
        price: naira(4500),
        compareAtPrice: naira(5000),
        badge: 'Save ₦500',
        planCode: 'MTN-10GB',
        sortOrder: 2,
      },
      {
        tenantId: 'tn_tekb',
        slug: 'glo-5gb',
        title: 'Glo 5GB — 30 days',
        description: 'Glo’s reliable data bundle at reseller pricing.',
        category: 'DATA',
        price: naira(2300),
        planCode: 'GLO-5GB',
        sortOrder: 3,
      },
      {
        tenantId: 'tn_tekb',
        slug: 'dstv-compact',
        title: 'DSTV Compact renewal',
        description: 'Renew your DSTV Compact subscription instantly.',
        category: 'CABLE',
        price: naira(19000),
        badge: 'Instant',
        sortOrder: 4,
      },
      {
        tenantId: 'tn_swift',
        slug: 'swift-mtn-2gb',
        title: 'SwiftLink MTN 2GB',
        description: 'Reseller-priced data for SwiftLink customers.',
        category: 'DATA',
        price: naira(1220),
        planCode: 'MTN-2GB',
        sortOrder: 1,
      },
    ]);

    /* --------------------------- Wallet transactions ---------------------- */
    const planPrice = async (code: string) => {
      const [plan] = await tx
        .select()
        .from(schema.plans)
        .where(and(eq(schema.plans.tenantId, 'tn_tekb'), eq(schema.plans.code, code)))
        .limit(1);
      return plan;
    };

    const postLedger = async (input: {
      userId: string;
      tenantId: string;
      type: 'CREDIT' | 'DEBIT';
      amount: number;
      source: string;
      reference: string;
      description: string;
      createdAt: Date;
      transactionId?: string;
      paymentId?: string;
    }) => {
      const [wallet] = await tx
        .select()
        .from(schema.wallets)
        .where(eq(schema.wallets.userId, input.userId))
        .limit(1);
      const before = wallet.balance;
      const after = input.type === 'CREDIT' ? before + input.amount : before - input.amount;
      await tx
        .update(schema.wallets)
        .set({ balance: after, ledgerBalance: after })
        .where(eq(schema.wallets.id, wallet.id));
      await tx.insert(schema.walletLedger).values({
        tenantId: input.tenantId,
        walletId: wallet.id,
        userId: input.userId,
        type: input.type,
        source: input.source,
        amount: input.amount,
        balanceBefore: before,
        balanceAfter: after,
        reference: input.reference,
        description: input.description,
        transactionId: input.transactionId ?? null,
        paymentId: input.paymentId ?? null,
        createdAt: input.createdAt,
      });
      return after;
    };

    const funding = await tx
      .insert(schema.payments)
      .values({
        id: 'pay_demo_funding',
        tenantId: 'tn_tekb',
        userId: 'usr_demo',
        reference: 'PV-SEED-DEMO-1',
        provider: 'PAYVESSEL',
        providerRef: 'PV-SEED-DEMO-1',
        method: 'RESERVED_ACCOUNT',
        amount: naira(100000),
        status: 'SUCCESS',
        narration: 'Wallet funding via reserved account',
        senderName: 'ADAEZE OKAFOR',
        senderBank: 'Guaranty Trust Bank',
        accountNumber: '9012345678',
        paidAt: daysAgo(20),
        createdAt: daysAgo(20),
        walletReference: 'FUND-PV-SEED-DEMO-1',
        rawJson: { seeded: true },
      })
      .returning();

    await postLedger({
      userId: 'usr_demo',
      tenantId: 'tn_tekb',
      type: 'CREDIT',
      amount: naira(100000),
      source: 'FUNDING',
      reference: 'FUND-PV-SEED-DEMO-1',
      description: 'Wallet funding via reserved account 9012345678',
      createdAt: daysAgo(20),
      paymentId: funding[0].id,
    });

    const mtn1gb = await planPrice('MTN-1GB');
    const mtn2gb = await planPrice('MTN-2GB');
    const dstvCompact = (
      await tx
        .select()
        .from(schema.plans)
        .where(and(eq(schema.plans.tenantId, 'tn_tekb'), eq(schema.plans.code, 'DSTV-COMPACT')))
        .limit(1)
    )[0];

    const txSeed = async (input: {
      id: string;
      userId: string;
      reference: string;
      service: string;
      status: string;
      amount: number;
      cost: number;
      network?: string;
      recipient: string;
      recipientName?: string;
      planCode?: string;
      planName?: string;
      billerCode?: string;
      createdAt: Date;
      failureReason?: string;
      refundedAt?: Date;
      providerId?: string;
      meta?: Record<string, unknown>;
    }) => {
      await tx.insert(schema.transactions).values({
        id: input.id,
        tenantId: 'tn_tekb',
        userId: input.userId,
        reference: input.reference,
        service: input.service,
        status: input.status,
        amount: input.amount,
        costPrice: input.cost,
        providerCost: input.status === 'SUCCESS' ? input.cost : 0,
        profit: input.status === 'SUCCESS' ? input.amount - input.cost : 0,
        network: input.network ?? null,
        recipient: input.recipient,
        recipientName: input.recipientName ?? null,
        planCode: input.planCode ?? null,
        planName: input.planName ?? null,
        billerCode: input.billerCode ?? null,
        providerId: input.providerId ?? mockAId,
        providerRef: input.providerId ? `SIM-${input.reference.slice(-8)}` : null,
        channel: 'WEB',
        failureReason: input.failureReason ?? null,
        refundedAt: input.refundedAt ?? null,
        completedAt: ['SUCCESS', 'FAILED', 'REVERSED'].includes(input.status) ? input.createdAt : null,
        metaJson: input.meta ?? null,
        createdAt: input.createdAt,
      });
    };

    await txSeed({
      id: 'txn_seed_1',
      userId: 'usr_demo',
      reference: 'DAT-SEED-001',
      service: 'DATA',
      status: 'SUCCESS',
      amount: mtn1gb.price,
      cost: mtn1gb.costPrice,
      network: 'MTN',
      recipient: '08031234567',
      planCode: 'MTN-1GB',
      planName: 'MTN 1GB',
      createdAt: daysAgo(19),
      meta: { size: '1GB', validity: '30 days' },
    });
    await postLedger({
      userId: 'usr_demo',
      tenantId: 'tn_tekb',
      type: 'DEBIT',
      amount: mtn1gb.price,
      source: 'PURCHASE',
      reference: 'TXN-DAT-SEED-001',
      description: 'DATA purchase · MTN 1GB',
      createdAt: daysAgo(19),
      transactionId: 'txn_seed_1',
    });

    await txSeed({
      id: 'txn_seed_2',
      userId: 'usr_demo',
      reference: 'AIR-SEED-002',
      service: 'AIRTIME',
      status: 'FAILED',
      amount: naira(500),
      cost: naira(500),
      network: 'AIRTEL',
      recipient: '08081234567',
      createdAt: daysAgo(9),
      failureReason: 'All providers declined the transaction',
      refundedAt: daysAgo(9),
    });
    await postLedger({
      userId: 'usr_demo',
      tenantId: 'tn_tekb',
      type: 'DEBIT',
      amount: naira(500),
      source: 'PURCHASE',
      reference: 'TXN-AIR-SEED-002',
      description: 'AIRTIME purchase',
      createdAt: daysAgo(9),
      transactionId: 'txn_seed_2',
    });
    await postLedger({
      userId: 'usr_demo',
      tenantId: 'tn_tekb',
      type: 'CREDIT',
      amount: naira(500),
      source: 'REFUND',
      reference: 'REFUND-AIR-SEED-002',
      description: 'Refund for failed airtime transaction',
      createdAt: daysAgo(9),
      transactionId: 'txn_seed_2',
    });

    await txSeed({
      id: 'txn_seed_3',
      userId: 'usr_demo',
      reference: 'ELC-SEED-003',
      service: 'ELECTRICITY',
      status: 'PROCESSING',
      amount: naira(5000),
      cost: naira(5000),
      network: 'IKEDC',
      recipient: '04123456789',
      recipientName: 'ADAEZE OKAFOR',
      billerCode: 'IKEDC',
      planName: 'Ikeja Electric',
      createdAt: daysAgo(0, 0.4),
      meta: { meterType: 'PREPAID', awaitingConfirmation: true },
    });
    await postLedger({
      userId: 'usr_demo',
      tenantId: 'tn_tekb',
      type: 'DEBIT',
      amount: naira(5000),
      source: 'PURCHASE',
      reference: 'TXN-ELC-SEED-003',
      description: 'ELECTRICITY purchase · Ikeja Electric',
      createdAt: daysAgo(0, 0.4),
      transactionId: 'txn_seed_3',
    });

    await txSeed({
      id: 'txn_seed_4',
      userId: 'usr_demo',
      reference: 'CAB-SEED-004',
      service: 'CABLE',
      status: 'SUCCESS',
      amount: dstvCompact.price,
      cost: dstvCompact.costPrice,
      network: 'DSTV',
      recipient: '7034123456',
      recipientName: 'ADAEZE OKAFOR',
      planCode: 'DSTV-COMPACT',
      planName: 'DSTV · DSTV Compact',
      billerCode: 'DSTV',
      createdAt: daysAgo(4),
    });
    await postLedger({
      userId: 'usr_demo',
      tenantId: 'tn_tekb',
      type: 'DEBIT',
      amount: dstvCompact.price,
      source: 'PURCHASE',
      reference: 'TXN-CAB-SEED-004',
      description: 'CABLE purchase · DSTV Compact',
      createdAt: daysAgo(4),
      transactionId: 'txn_seed_4',
    });

    await postLedger({
      userId: 'usr_tunde',
      tenantId: 'tn_tekb',
      type: 'CREDIT',
      amount: naira(20000),
      source: 'FUNDING',
      reference: 'FUND-SEED-TUNDE-1',
      description: 'Wallet funding (seed)',
      createdAt: daysAgo(20),
    });

    await txSeed({
      id: 'txn_seed_5',
      userId: 'usr_tunde',
      reference: 'DAT-SEED-005',
      service: 'DATA',
      status: 'SUCCESS',
      amount: naira(700),
      cost: naira(630),
      network: 'MTN',
      recipient: '08035550001',
      planCode: 'MTN-1GB',
      planName: 'MTN 1GB',
      createdAt: daysAgo(18),
    });
    await postLedger({
      userId: 'usr_tunde',
      tenantId: 'tn_tekb',
      type: 'DEBIT',
      amount: naira(700),
      source: 'PURCHASE',
      reference: 'TXN-DAT-SEED-005',
      description: 'DATA purchase · MTN 1GB',
      createdAt: daysAgo(18),
      transactionId: 'txn_seed_5',
    });

    await txSeed({
      id: 'txn_seed_6',
      userId: 'usr_tunde',
      reference: 'AIR-SEED-006',
      service: 'AIRTIME',
      status: 'SUCCESS',
      amount: naira(1000),
      cost: naira(1000),
      network: 'MTN',
      recipient: '08035550001',
      createdAt: daysAgo(12),
    });
    await postLedger({
      userId: 'usr_tunde',
      tenantId: 'tn_tekb',
      type: 'DEBIT',
      amount: naira(1000),
      source: 'PURCHASE',
      reference: 'TXN-AIR-SEED-006',
      description: 'AIRTIME purchase',
      createdAt: daysAgo(12),
      transactionId: 'txn_seed_6',
    });

    const commissionRows = [
      {
        id: 'com_seed_1',
        transactionId: 'txn_seed_5',
        amount: Math.round((naira(700) * 200) / 10000),
        rateBps: 200,
        createdAt: daysAgo(18),
      },
      {
        id: 'com_seed_2',
        transactionId: 'txn_seed_6',
        amount: Math.round((naira(1000) * 100) / 10000),
        rateBps: 100,
        createdAt: daysAgo(12),
      },
    ];
    for (const commission of commissionRows) {
      await tx.insert(schema.commissions).values({
        id: commission.id,
        tenantId: 'tn_tekb',
        referrerId: 'usr_demo',
        referralId: 'ref_tunde',
        transactionId: commission.transactionId,
        amount: commission.amount,
        rateBps: commission.rateBps,
        kind: 'REFERRAL',
        status: 'PAID',
        availableAt: commission.createdAt,
        creditedAt: commission.createdAt,
        createdAt: commission.createdAt,
      });
      await postLedger({
        userId: 'usr_demo',
        tenantId: 'tn_tekb',
        type: 'CREDIT',
        amount: commission.amount,
        source: 'COMMISSION',
        reference: `COMM-${commission.transactionId}`,
        description: 'Referral commission',
        createdAt: commission.createdAt,
        transactionId: commission.transactionId,
      });
    }

    /* ------------------------------- SWIFT data --------------------------- */
    await postLedger({
      userId: 'usr_swift_user',
      tenantId: 'tn_swift',
      type: 'CREDIT',
      amount: naira(5000),
      source: 'FUNDING',
      reference: 'FUND-SWIFT-SEED-1',
      description: 'Wallet funding (seed)',
      createdAt: daysAgo(6),
    });
    await tx.insert(schema.transactions).values({
      id: 'txn_swift_1',
      tenantId: 'tn_swift',
      userId: 'usr_swift_user',
      reference: 'DAT-SWIFT-001',
      service: 'DATA',
      status: 'SUCCESS',
      amount: naira(720),
      costPrice: naira(630),
      providerCost: naira(630),
      profit: naira(90),
      network: 'MTN',
      recipient: '08099887700',
      planCode: 'MTN-1GB',
      planName: 'MTN 1GB',
      providerId: 'prv_swift_mock',
      channel: 'WEB',
      completedAt: daysAgo(5),
      createdAt: daysAgo(5),
    });

    /* ----------------------------- Notifications -------------------------- */
    await tx.insert(schema.notifications).values([
      {
        tenantId: 'tn_tekb',
        userId: 'usr_demo',
        event: 'wallet.funded',
        title: 'Wallet credited with ₦100,000',
        body: 'Your wallet was funded successfully via your reserved account 9012345678.',
        channel: 'IN_APP',
        status: 'SENT',
        sentAt: daysAgo(20),
        readAt: daysAgo(19),
        createdAt: daysAgo(20),
      },
      {
        tenantId: 'tn_tekb',
        userId: 'usr_demo',
        event: 'transaction.success',
        title: 'Transaction successful ✅',
        body: 'CABLE · DSTV Compact · ₦19,000 · Reference CAB-SEED-004',
        channel: 'IN_APP',
        status: 'SENT',
        sentAt: daysAgo(4),
        createdAt: daysAgo(4),
      },
      {
        tenantId: 'tn_tekb',
        userId: 'usr_demo',
        event: 'commission.earned',
        title: 'Referral commission earned',
        body: 'You earned ₦20.00 from Tunde’s data purchase.',
        channel: 'IN_APP',
        status: 'SENT',
        sentAt: daysAgo(18),
        createdAt: daysAgo(18),
      },
    ]);

    /* ------------------------------- WhatsApp ----------------------------- */
    await tx.insert(schema.whatsappSessions).values({
      tenantId: 'tn_tekb',
      waId: '2348031234567',
      userId: 'usr_demo',
      state: 'MENU',
      contextJson: {},
      lastMessageAt: daysAgo(2),
    });
    await tx.insert(schema.whatsappMessages).values([
      {
        tenantId: 'tn_tekb',
        waId: '2348031234567',
        direction: 'INBOUND',
        body: 'hi',
        status: 'RECEIVED',
        createdAt: daysAgo(2, 1),
      },
      {
        tenantId: 'tn_tekb',
        waId: '2348031234567',
        direction: 'OUTBOUND',
        body: 'Welcome back Adaeze 👋\nYour balance is ₦35,520.00.\n\n1️⃣ Buy data\n2️⃣ Buy airtime\n3️⃣ Wallet balance\n4️⃣ Recent transactions\n5️⃣ Support\n\n0️⃣ Cancel',
        status: 'SIMULATED',
        createdAt: daysAgo(2, 1),
      },
    ]);

    /* -------------------------------- Audit ------------------------------- */
    await tx.insert(schema.auditLogs).values([
      {
        tenantId: 'tn_tekb',
        actorId: 'usr_admin',
        action: 'kyc.approved',
        entity: 'kyc_submission',
        entityId: 'kyc_demo',
        ip: '102.89.34.12',
        createdAt: daysAgo(58),
      },
      {
        tenantId: 'tn_tekb',
        actorId: 'usr_admin',
        action: 'provider.updated',
        entity: 'provider',
        entityId: mockAId,
        metaJson: { priority: 10, service: 'all' },
        createdAt: daysAgo(10),
      },
      {
        tenantId: 'tn_tekb',
        actorId: 'usr_admin',
        action: 'pin_batch.uploaded',
        entity: 'pin_batch',
        entityId: 'pin_batch_seed',
        metaJson: { quantity: 25 },
        createdAt: daysAgo(12),
      },
    ]);
  });

  const [demoWallet] = await db
    .select()
    .from(schema.wallets)
    .where(eq(schema.wallets.userId, 'usr_demo'));

  console.log('\n✅ Seed complete');
  console.log(`   Database: ${DB_FILE}`);
  console.log(`   Demo wallet balance: ₦${(demoWallet.balance / 100).toLocaleString()}`);
  console.log('\n   Sign in:');
  console.log('   • Platform super admin  platform@tekb.ng  / Admin@12345');
  console.log('   • Tenant admin          admin@tekb.ng     / Admin@12345');
  console.log('   • Customer              demo@tekb.ng      / Demo@12345');
  console.log('   • Second tenant admin   admin@swiftlink.ng / Admin@12345');
  console.log('\n   Second tenant: http://swiftlink.localhost:3000 (or ?tenant=swiftlink)\n');
}

main()
  .then(async () => {
    await closeDatabase();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(error);
    await closeDatabase().catch(() => undefined);
    process.exit(1);
  });
