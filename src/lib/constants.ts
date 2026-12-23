export const SERVICES = [
  'DATA',
  'AIRTIME',
  'ELECTRICITY',
  'CABLE',
  'RECHARGE_PIN',
  'EXAM_PIN',
] as const;

export type ServiceType = (typeof SERVICES)[number];

export const SERVICE_META: Record<
  ServiceType,
  { label: string; short: string; description: string; icon: string; href: string }
> = {
  DATA: {
    label: 'Mobile Data',
    short: 'Data',
    description: 'All networks — SME, corporate & gifting bundles',
    icon: 'Wifi',
    href: '/dashboard/data',
  },
  AIRTIME: {
    label: 'Airtime Top-up',
    short: 'Airtime',
    description: 'Instant airtime on MTN, Glo, Airtel & 9mobile',
    icon: 'Phone',
    href: '/dashboard/airtime',
  },
  ELECTRICITY: {
    label: 'Electricity',
    short: 'Power',
    description: 'Prepaid & postpaid tokens for every disco',
    icon: 'Zap',
    href: '/dashboard/electricity',
  },
  CABLE: {
    label: 'Cable TV',
    short: 'Cable',
    description: 'DSTV, GOtv & StarTimes renewals',
    icon: 'Tv',
    href: '/dashboard/cable',
  },
  RECHARGE_PIN: {
    label: 'Recharge PINs',
    short: 'PINs',
    description: 'Instant airtime recharge cards',
    icon: 'KeyRound',
    href: '/dashboard/pins/recharge',
  },
  EXAM_PIN: {
    label: 'Exam PINs',
    short: 'Exam',
    description: 'WAEC, NECO, NABTEB & NBAIS result checkers',
    icon: 'GraduationCap',
    href: '/dashboard/pins/exam',
  },
};

export const DATA_PLAN_TYPES = ['SME', 'CG', 'GIFTING', 'DATA SHARE'] as const;
export type DataPlanType = (typeof DATA_PLAN_TYPES)[number];

export const DATA_PLAN_TYPE_META: Record<DataPlanType, { label: string; description: string }> = {
  SME: { label: 'SME', description: 'Standard SME data bundles' },
  CG: { label: 'CG', description: 'Corporate gifting bundles' },
  GIFTING: { label: 'Gifting', description: 'Gifting bundles for another number' },
  'DATA SHARE': { label: 'Data Share', description: 'Shareable data bundles' },
};

export const NETWORKS = ['MTN', 'GLO', 'AIRTEL', '9MOBILE'] as const;
export type Network = (typeof NETWORKS)[number];

export const NETWORK_META: Record<
  Network,
  { label: string; color: string; bg: string; text: string; prefixes: string[] }
> = {
  MTN: {
    label: 'MTN',
    color: '#FFCC00',
    bg: 'bg-[#FFCC00]',
    text: 'text-[#111]',
    prefixes: ['0803', '0806', '0703', '0706', '0813', '0816', '0810', '0814', '0903', '0906', '0913', '0916', '0704'],
  },
  GLO: {
    label: 'Glo',
    color: '#55B947',
    bg: 'bg-[#55B947]',
    text: 'text-white',
    prefixes: ['0805', '0807', '0705', '0815', '0811', '0905', '0915'],
  },
  AIRTEL: {
    label: 'Airtel',
    color: '#E40000',
    bg: 'bg-[#E40000]',
    text: 'text-white',
    prefixes: ['0802', '0808', '0708', '0812', '0701', '0902', '0901', '0904', '0907', '0912'],
  },
  '9MOBILE': {
    label: '9mobile',
    color: '#006B53',
    bg: 'bg-[#006B53]',
    text: 'text-white',
    prefixes: ['0809', '0817', '0818', '0908', '0909'],
  },
};

export const NIGERIAN_STATES = [
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'FCT - Abuja',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
] as const;

export type NigerianState = (typeof NIGERIAN_STATES)[number];

export const TRANSACTION_STATUSES = ['PENDING', 'PROCESSING', 'SUCCESS', 'FAILED', 'REVERSED'] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const TRANSACTION_STATUS_META: Record<
  TransactionStatus,
  { label: string; className: string; dot: string }
> = {
  PENDING: { label: 'Pending', className: 'badge-warning', dot: 'bg-amber-500' },
  PROCESSING: { label: 'Processing', className: 'badge-info', dot: 'bg-sky-500' },
  SUCCESS: { label: 'Successful', className: 'badge-success', dot: 'bg-emerald-500' },
  FAILED: { label: 'Failed', className: 'badge-danger', dot: 'bg-rose-500' },
  REVERSED: { label: 'Reversed', className: 'badge-neutral', dot: 'bg-slate-400' },
};

export const KYC_STATUSES = ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED'] as const;
export type KycStatus = (typeof KYC_STATUSES)[number];

export const ROLES = ['SUPER_ADMIN', 'ADMIN', 'STAFF', 'USER'] as const;
export type Role = (typeof ROLES)[number];

export const ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'STAFF'];

export function isAdminRole(role?: string | null): boolean {
  return !!role && ADMIN_ROLES.includes(role as Role);
}

export const CHANNELS = ['WEB', 'ANDROID', 'WHATSAPP', 'STORE', 'API'] as const;
export type Channel = (typeof CHANNELS)[number];

export const NOTIFICATION_EVENTS = {
  WELCOME: 'welcome',
  KYC_SUBMITTED: 'kyc.submitted',
  KYC_APPROVED: 'kyc.approved',
  KYC_REJECTED: 'kyc.rejected',
  WALLET_FUNDED: 'wallet.funded',
  RESERVED_ACCOUNT_CREATED: 'wallet.account_created',
  TRANSACTION_SUCCESS: 'transaction.success',
  TRANSACTION_FAILED: 'transaction.failed',
  TRANSACTION_PENDING: 'transaction.pending',
  REFERRAL_SIGNUP: 'referral.signup',
  REFERRAL_QUALIFIED: 'referral.qualified',
  COMMISSION_EARNED: 'commission.earned',
  COMMISSION_PAID: 'commission.paid',
  PIN_LOW_STOCK: 'inventory.low_stock',
  PIN_SOLD: 'inventory.pin_sold',
  PROVIDER_RETRY: 'provider.retry',
  LOGIN_NEW_DEVICE: 'security.login',
  ADMIN_BROADCAST: 'admin.broadcast',
} as const;

export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[keyof typeof NOTIFICATION_EVENTS];

export const EXAM_BODIES = ['WAEC', 'NECO', 'NABTEB', 'NBAIS'] as const;

export const PROVIDER_PRESETS = [
  {
    adapterKey: 'tekbhub',
    name: 'TekB Hub',
    docsUrl: 'https://tekbhub.com/user/api-docs',
    kind: 'VTU',
    authType: 'basic-token' as const,
    description: 'TekB Hub VTU API — data, airtime, bills and PINs.',
  },
  {
    adapterKey: 'maatopup',
    name: 'Maatopup',
    docsUrl: 'https://maatopup.com/docs/',
    kind: 'VTU',
    authType: 'api-key' as const,
    description: 'Maatopup API — airtime, data, cable, electricity and PIN services.',
  },
  {
    adapterKey: 'quicklysim',
    name: 'QuicklySIM',
    docsUrl: 'https://quicklysim.com/user/api-docs',
    kind: 'VTU',
    authType: 'auto' as const,
    description: 'QuicklySIM SIM automation API for data and airtime. Uses the dashboard JWT/API token, with Basic email/password fallback.',
  },
  {
    adapterKey: 'payvessel',
    name: 'PayVessel',
    docsUrl: 'https://docs.payvessel.com/accept-payment/customer-reserved-account',
    kind: 'PAYMENT',
    authType: 'header-pair' as const,
    description: 'PayVessel customer reserved accounts & wallet funding webhooks.',
  },
  {
    adapterKey: 'mock',
    name: 'Sandbox Simulator',
    docsUrl: '/docs#sandbox',
    kind: 'VTU',
    authType: 'api-key' as const,
    description: 'Deterministic sandbox provider for demos and failover testing.',
  },
] as const;

export const NIGERIAN_TZ = 'Africa/Lagos';

/** After this long away from the app the transaction PIN is required again. */
export const IDLE_PIN_TIMEOUT_MS = 60 * 60 * 1000;

export const DEFAULT_NOTIFICATION_PREFERENCES: Record<string, { email: boolean; sms: boolean; push: boolean; whatsapp: boolean }> = {
  [NOTIFICATION_EVENTS.WELCOME]: { email: true, sms: false, push: true, whatsapp: false },
  [NOTIFICATION_EVENTS.KYC_SUBMITTED]: { email: true, sms: false, push: true, whatsapp: false },
  [NOTIFICATION_EVENTS.KYC_APPROVED]: { email: true, sms: true, push: true, whatsapp: true },
  [NOTIFICATION_EVENTS.KYC_REJECTED]: { email: true, sms: false, push: true, whatsapp: true },
  [NOTIFICATION_EVENTS.WALLET_FUNDED]: { email: true, sms: true, push: true, whatsapp: true },
  [NOTIFICATION_EVENTS.TRANSACTION_SUCCESS]: { email: true, sms: false, push: true, whatsapp: true },
  [NOTIFICATION_EVENTS.TRANSACTION_FAILED]: { email: true, sms: true, push: true, whatsapp: true },
  [NOTIFICATION_EVENTS.REFERRAL_QUALIFIED]: { email: true, sms: false, push: true, whatsapp: false },
  [NOTIFICATION_EVENTS.COMMISSION_EARNED]: { email: true, sms: false, push: true, whatsapp: false },
};
