import { getTenantOrThrow } from '@/lib/tenant';
import { PublicHeader } from '@/components/public-header';
import { PublicFooter } from '@/components/public-footer';
import { getAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Privacy Policy' };

export default async function PrivacyPage() {
  const tenant = await getTenantOrThrow();
  const auth = await getAuth();
  return (
    <div className="min-h-screen bg-white">
      <PublicHeader tenantName={tenant.name} tenantLogoUrl={tenant.logoUrl} signedIn={Boolean(auth)} whatsappNumber={tenant.whatsappNumber} />
      <article className="container-page max-w-3xl py-14">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-brand-700">Legal</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-950">Privacy Policy</h1>
        <p className="mt-2 text-[12.5px] text-ink-500">Last updated: {new Date().toLocaleDateString('en-NG', { year: 'numeric', month: 'long', day: 'numeric' })}</p>

        <div className="mt-8 space-y-6 text-[13.5px] leading-relaxed text-ink-600">
          <p>
            {tenant.name} collects only the information needed to provide VTU services, verify your identity, process transactions
            and meet legal obligations. This policy explains what we store and how it is protected.
          </p>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">Information we collect</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Account details: name, email address, phone number and hashed password.</li>
              <li>KYC details: BVN or NIN, stored encrypted, with only a masked version displayed.</li>
              <li>Transaction data: services purchased, recipients, amounts, statuses and provider attempts.</li>
              <li>Technical data: session metadata, IP address and device/user-agent for security and fraud prevention.</li>
              <li>Communication data: WhatsApp messages sent to our bot and notification delivery logs.</li>
            </ul>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">How we use it</h2>
            <p className="mt-1.5">
              To deliver purchases, verify bill customers, route transactions through licensed providers, prevent fraud, calculate
              referral commissions, send service notifications, provide support, and comply with applicable regulations. We do not
              sell personal data.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">Sharing</h2>
            <p className="mt-1.5">
              We share the minimum necessary data with VTU providers (phone number or meter number for fulfilment), PayVessel
              (reserved account and payment confirmations), email/SMS/push providers, and WhatsApp Cloud API. Providers are bound by
              their own security obligations.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">Security</h2>
            <p className="mt-1.5">
              Passwords and transaction PINs are bcrypt-hashed. Provider credentials and KYC identifiers are encrypted with
              AES-256-GCM. Sessions use signed, HTTP-only cookies, can be revoked, and never bind to a single network so normal
              mobile switching does not log you out. Administrative actions are recorded in tenant-scoped audit logs.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">Retention & your rights</h2>
            <p className="mt-1.5">
              Transaction and KYC records are retained as required by financial regulations. You may request access, correction or
              deletion of other personal data, and can export your transaction history by contacting support. Account closure
              requests are reviewed for regulatory retention obligations.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">Contact</h2>
            <p className="mt-1.5">
              Privacy questions: {tenant.supportEmail ?? 'support'} · {tenant.supportPhone ?? ''}
            </p>
          </section>
        </div>
      </article>
      <PublicFooter tenant={tenant} signedIn={Boolean(auth)} />
    </div>
  );
}
