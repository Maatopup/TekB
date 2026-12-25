import { z } from 'zod';
import { DATA_PLAN_TYPES, NETWORKS, NIGERIAN_STATES, SERVICES } from './constants';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[a-zA-Z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254);

/** Normalises Nigerian numbers to 0XXXXXXXXXX (11 digits). */
export function normalizeNigerianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let local = digits;
  if (digits.startsWith('234') && digits.length === 13) local = `0${digits.slice(3)}`;
  else if (digits.startsWith('0') && digits.length === 11) local = digits;
  else if (digits.length === 10) local = `0${digits}`;
  if (!/^0[789][01]\d{8}$/.test(local)) return null;
  return local;
}

export function toWhatsappId(phone: string): string {
  const normalized = normalizeNigerianPhone(phone) ?? phone.replace(/\D/g, '');
  return normalized.startsWith('0') ? `234${normalized.slice(1)}` : normalized;
}

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const normalized = normalizeNigerianPhone(v);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid Nigerian phone number' });
      return z.NEVER;
    }
    return normalized;
  });

export const registerSchema = z.object({
  firstName: z.string().trim().min(2, 'First name is too short').max(60),
  lastName: z.string().trim().min(2, 'Last name is too short').max(60),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  referralCode: z.string().trim().max(20).optional().or(z.literal('')),
  acceptTerms: z.literal(true, { message: 'You must accept the terms to continue' }),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password').max(128),
});

export const kycSubmitSchema = z.object({
  idType: z.enum(['BVN', 'NIN']),
  idNumber: z.string().trim().regex(/^\d{11}$/, 'BVN/NIN must be 11 digits'),
  fullName: z.string().trim().min(3).max(120),
  dateOfBirth: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  documentUrl: z.string().trim().url().max(500).optional().or(z.literal('')),
});

export const transactionSchema = z.object({
  service: z.enum(SERVICES),
  planCode: z.string().trim().min(1).max(80).optional(),
  network: z.enum(NETWORKS).optional(),
  billerCode: z.string().trim().min(1).max(80).optional(),
  recipient: z.string().trim().min(1).max(120).optional(),
  amount: z.coerce.number().int().min(0).max(10_000_000).optional(),
  meterType: z.string().trim().max(30).optional(),
  recipientName: z.string().trim().max(120).optional(),
  businessName: z.string().trim().max(80).optional(),
  channel: z.enum(['WEB', 'ANDROID', 'WHATSAPP', 'STORE', 'API']).optional(),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
  verificationToken: z.string().trim().max(1000).optional(),
  storefrontItemId: z.string().trim().max(80).optional(),
  storefrontVariation: z.record(z.string(), z.string().trim().max(60)).optional(),
  pinProductId: z.string().trim().max(80).optional(),
});

export const verifyCustomerSchema = z.object({
  service: z.enum(['ELECTRICITY', 'CABLE']),
  billerCode: z.string().trim().min(1).max(80),
  recipient: z.string().trim().min(3).max(40),
  meterType: z.string().trim().max(30).optional(),
});

export const fundWalletSchema = z.object({
  amount: z.coerce.number().int().min(100_00, 'Minimum funding is ₦100').max(10_000_000_00),
});

export const providerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and dashes')
    .min(2)
    .max(50),
  adapterKey: z.enum(['tekbhub', 'maatopup', 'quicklysim', 'generic', 'payvessel']),
  kind: z.enum(['VTU', 'PAYMENT', 'KYC']).default('VTU'),
  baseUrl: z.string().trim().url().max(300).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'DISABLED', 'MAINTENANCE']).default('ACTIVE'),
  credentials: z.record(z.string(), z.string()).optional(),
  config: z.record(z.string(), z.any()).optional(),
});

export const providerServiceSchema = z.object({
  providerId: z.string().min(1),
  service: z.enum(SERVICES),
  enabled: z.boolean(),
  priority: z.coerce.number().int().min(1).max(999),
});

const planBaseSchema = z.object({
  service: z.enum(['DATA', 'AIRTIME', 'CABLE']).default('DATA'),
  // Cable TV providers (DSTV, GOTV, STARTIMES) are not mobile networks.
  network: z.string().trim().min(1).max(60),
  code: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(120),
  size: z.string().trim().max(40).optional(),
  validity: z.string().trim().max(60).optional(),
  price: z.coerce.number().int().min(0),
  costPrice: z.coerce.number().int().min(0).optional(),
  category: z.enum(DATA_PLAN_TYPES).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
  providerCodes: z.record(z.string(), z.string()).optional(),
});

export const planSchema = planBaseSchema.superRefine((value, ctx) => {
  if (
    (value.service === 'DATA' || value.service === 'AIRTIME') &&
    !(NETWORKS as readonly string[]).includes(value.network)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['network'],
      message: `Network must be one of ${NETWORKS.join(', ')}`,
    });
  }
});

export const planPatchSchema = planBaseSchema.partial().superRefine((value, ctx) => {
  if (
    (value.service === 'DATA' || value.service === 'AIRTIME') &&
    value.network &&
    !(NETWORKS as readonly string[]).includes(value.network)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['network'],
      message: `Network must be one of ${NETWORKS.join(', ')}`,
    });
  }
});

export const pinProductSchema = z.object({
  service: z.enum(['RECHARGE_PIN', 'EXAM_PIN']),
  providerKind: z.string().trim().min(2).max(40),
  code: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional(),
  faceValue: z.coerce.number().int().min(0),
  price: z.coerce.number().int().min(0),
  costPrice: z.coerce.number().int().min(0).optional(),
  source: z.enum(['MANUAL', 'API']).default('MANUAL'),
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});

export const uploadPinsSchema = z.object({
  productId: z.string().min(1),
  notes: z.string().trim().max(300).optional(),
  pins: z
    .array(
      z.object({
        serial: z.string().trim().min(1).max(80),
        pin: z.string().trim().min(4).max(60),
      }),
    )
    .min(1, 'Add at least one PIN')
    .max(5000, 'Upload at most 5000 PINs at a time'),
});

export const commissionRuleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  service: z.enum(SERVICES).optional().or(z.literal('')),
  rateBps: z.coerce.number().int().min(0).max(2000),
  flatAmount: z.coerce.number().int().min(0).optional(),
  minTransaction: z.coerce.number().int().min(0).optional(),
  holdHours: z.coerce.number().int().min(0).max(720).optional(),
  isActive: z.boolean().optional(),
});

export const supportContactSchema = z.object({
  label: z.string().trim().min(2).max(80),
  department: z.enum(['SUPPORT', 'SALES', 'TECHNICAL', 'BILLING']),
  name: z.string().trim().min(2).max(80),
  whatsappNumber: z.string().trim().min(10).max(20),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  email: z.string().trim().email().optional().or(z.literal('')),
  availability: z.string().trim().max(120).optional().or(z.literal('')),
  isPrimary: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const tenantSettingsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  legalName: z.string().trim().max(160).optional().or(z.literal('')),
  tagline: z.string().trim().max(160).optional(),
  description: z.string().trim().max(600).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  logoUrl: z.string().trim().url().max(300).optional().or(z.literal('')),
  supportEmail: z.string().trim().email().optional().or(z.literal('')),
  supportPhone: z.string().trim().max(20).optional().or(z.literal('')),
  whatsappNumber: z.string().trim().max(20).optional().or(z.literal('')),
  kycRequiredForFunding: z.boolean().optional(),
  storefrontEnabled: z.boolean().optional(),
  referralEnabled: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
  maintenanceMode: z.boolean().optional(),
  apiMode: z.enum(['SANDBOX', 'LIVE']).optional(),
  settings: z.record(z.string(), z.any()).optional(),
});

export const tenantSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,40}$/, 'Slug must be 2-40 lowercase letters, numbers or dashes'),
  domain: z.string().trim().toLowerCase().max(150).optional().or(z.literal('')),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  adminEmail: emailSchema,
  adminFirstName: z.string().trim().min(2).max(60),
  adminLastName: z.string().trim().min(2).max(60),
  adminPhone: phoneSchema.optional(),
});

export const whatsappConfigSchema = z.object({
  enabled: z.boolean().optional(),
  phoneNumberId: z.string().trim().max(60).optional().or(z.literal('')),
  businessAccountId: z.string().trim().max(60).optional().or(z.literal('')),
  accessToken: z.string().trim().max(1000).optional().or(z.literal('')),
  verifyToken: z.string().trim().max(120).optional().or(z.literal('')),
  appSecret: z.string().trim().max(200).optional().or(z.literal('')),
  welcome: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const whatsappContactSchema = z.object({
  whatsappNumber: z.string().trim().max(20).optional().or(z.literal('')),
  supportPhone: z.string().trim().max(20).optional().or(z.literal('')),
  supportEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
  supportHours: z.string().trim().max(120).optional().or(z.literal('')),
});

export const storefrontVariationSchema = z.object({
  name: z.string().trim().min(1).max(40),
  options: z.array(z.string().trim().min(1).max(60)).min(1).max(20),
});

const storefrontImageUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) =>
      value === '' ||
      /^https?:\/\/\S+$/i.test(value) ||
      /^\/api\/storefront\/images\/[A-Za-z0-9._~%-]+(?:\?v=\d+)?$/.test(value),
    'Enter a valid image URL',
  );

export const storefrontItemSchema = z.object({
  title: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,80}$/)
    .optional(),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  category: z.string().trim().min(1).max(40).optional(),
  price: z.coerce.number().int().min(0),
  compareAtPrice: z.coerce.number().int().min(0).optional(),
  badge: z.string().trim().max(30).optional().or(z.literal('')),
  imageUrl: storefrontImageUrlSchema.optional(),
  planCode: z.string().trim().max(60).optional().or(z.literal('')),
  requiresShipping: z.boolean().optional(),
  variations: z.array(storefrontVariationSchema).max(10).optional(),
  isActive: z.boolean().optional(),
});

export const shippingAddressSchema = z.object({
  name: z.string().trim().min(2, 'Enter the recipient name').max(80),
  phone: phoneSchema,
  street: z.string().trim().min(5, 'Enter the street address').max(300),
  city: z.string().trim().min(2, 'Enter the city or town').max(80),
  state: z.enum(NIGERIAN_STATES, { message: 'Select a state' }),
});

export const storeOrderSchema = z.object({
  itemId: z.string().trim().min(1).max(80),
  shipping: shippingAddressSchema,
  variation: z.record(z.string(), z.string().trim().max(60)).optional(),
  saveAddress: z.boolean().optional(),
  transactionPin: z.string().max(8).optional(),
  idempotencyKey: z.string().trim().min(8).max(100),
});

export const storefrontOrderStatusSchema = z.object({
  id: z.string().trim().min(1),
  status: z.enum(['PROCESSING', 'SHIPPED', 'COMPLETED']),
});

export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(2).max(60),
  phone: phoneSchema,
  notifyEmail: z.boolean().optional(),
  notifySms: z.boolean().optional(),
  notifyPush: z.boolean().optional(),
  notifyWhatsapp: z.boolean().optional(),
  shippingName: z.string().trim().max(80).optional().or(z.literal('')),
  shippingPhone: phoneSchema.optional().or(z.literal('')),
  shippingStreet: z.string().trim().max(300).optional().or(z.literal('')),
  shippingCity: z.string().trim().max(80).optional().or(z.literal('')),
  shippingState: z.enum(NIGERIAN_STATES).optional().or(z.literal('')),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

export const transactionPinSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, 'PIN must be 4 digits'),
  currentPassword: z.string().min(1),
});

export function zodMessage(error: z.ZodError): string {
  return error.issues.map((i) => i.message).join('. ');
}
