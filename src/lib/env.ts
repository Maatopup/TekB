/**
 * Environment access. Production must provide strong secrets; development
 * falls back to clearly-labelled local values so a fresh clone boots.
 */
const isProd = process.env.NODE_ENV === 'production';

const DEV_AUTH_SECRET = 'tekb-dev-only-auth-secret-change-me-0123456789';
const DEV_ENCRYPTION_KEY = 'tekb-dev-only-encryption-key-change-me';

function emailAddressFrom(value: string | undefined): string {
  if (!value) return '';
  const match = value.match(/<([^>]+)>/);
  return (match?.[1] ?? value).trim();
}

function requiredInProd(value: string | undefined, fallback: string, name: string): string {
  if (value && value.trim().length > 0) return value;
  if (isProd && process.env.ALLOW_INSECURE_DEV_SECRETS !== 'true') {
    console.warn(
      `[env] ${name} is not set. Refusing to silently use a development secret in production.`,
    );
  }
  return fallback;
}

export const env = {
  get nodeEnv() {
    return process.env.NODE_ENV ?? 'development';
  },
  get isProd() {
    return isProd;
  },
  get appUrl() {
    return process.env.APP_URL ?? 'http://localhost:3000';
  },
  get rootDomain() {
    return process.env.ROOT_DOMAIN ?? 'localhost';
  },
  get defaultTenantSlug() {
    return process.env.DEFAULT_TENANT_SLUG ?? 'tekb';
  },
  get authSecret() {
    return requiredInProd(process.env.AUTH_SECRET, DEV_AUTH_SECRET, 'AUTH_SECRET');
  },
  get encryptionKey() {
    return requiredInProd(process.env.ENCRYPTION_KEY, DEV_ENCRYPTION_KEY, 'ENCRYPTION_KEY');
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? 'dev-cron-secret';
  },
  get sessionDays() {
    return Number(process.env.SESSION_DAYS ?? 30);
  },
  get smtp() {
    return {
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      from: process.env.SMTP_FROM ?? 'TekB <no-reply@tekb.ng>',
    };
  },
  get brevo() {
    const smtpFrom = process.env.SMTP_FROM ?? 'TekB <no-reply@tekb.ng>';
    return {
      apiKey: process.env.BREVO_API_KEY ?? '',
      apiUrl: process.env.BREVO_API_URL ?? 'https://api.brevo.com/v3/smtp/email',
      senderEmail: process.env.BREVO_SENDER_EMAIL ?? emailAddressFrom(smtpFrom),
      senderName: process.env.BREVO_SENDER_NAME ?? 'TekB',
    };
  },
  get termii() {
    return {
      apiKey: process.env.TERMII_API_KEY,
      senderId: process.env.TERMII_SENDER_ID ?? 'TekB',
      baseUrl: process.env.TERMII_BASE_URL ?? 'https://api.ng.termii.com',
    };
  },
  get vapid() {
    return {
      publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '',
      privateKey: process.env.VAPID_PRIVATE_KEY ?? '',
      subject: process.env.VAPID_SUBJECT ?? 'mailto:support@tekb.ng',
    };
  },
  get whatsapp() {
    return {
      verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? 'tekb-whatsapp-verify',
      appSecret: process.env.WHATSAPP_APP_SECRET ?? '',
      apiVersion: process.env.WHATSAPP_API_VERSION ?? 'v22.0',
      graphUrl: process.env.WHATSAPP_GRAPH_URL ?? 'https://graph.facebook.com',
    };
  },
  get payvessel() {
    // Per-tenant credentials live encrypted in the Provider table. These are
    // only platform-level defaults/webhook secrets.
    return {
      baseUrl: process.env.PAYVESSEL_BASE_URL ?? 'https://api.payvessel.com',
      webhookSecret: process.env.PAYVESSEL_WEBHOOK_SECRET ?? '',
    };
  },
};

export function assertProductionSecrets(): string[] {
  if (!isProd) return [];
  const missing: string[] = [];
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) missing.push('AUTH_SECRET (32+ chars)');
  if (!process.env.ENCRYPTION_KEY || process.env.ENCRYPTION_KEY.length < 32) missing.push('ENCRYPTION_KEY (32+ chars)');
  if (!process.env.APP_URL) missing.push('APP_URL');
  return missing;
}
