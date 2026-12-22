import { getTenantOrThrow } from '@/lib/tenant';
import { PublicHeader } from '@/components/public-header';
import { PublicFooter } from '@/components/public-footer';
import { getAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Terms of Service' };

export default async function TermsPage() {
  const tenant = await getTenantOrThrow();
  const auth = await getAuth();
  return (
    <div className="min-h-screen bg-white">
      <PublicHeader tenantName={tenant.name} tenantLogoUrl={tenant.logoUrl} signedIn={Boolean(auth)} whatsappNumber={tenant.whatsappNumber} />
      <article className="container-page max-w-3xl py-14 prose-sm">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-brand-700">Legal</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-950">Terms of Service</h1>
        <p className="mt-2 text-[12.5px] text-ink-500">Last updated: {new Date().toLocaleDateString('en-NG', { year: 'numeric', month: 'long', day: 'numeric' })}</p>

        <div className="mt-8 space-y-6 text-[13.5px] leading-relaxed text-ink-600">
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">1. About these terms</h2>
            <p className="mt-1.5">
              These terms govern your use of {tenant.name} ({tenant.legalName ?? tenant.name}), a VTU platform for purchasing
              mobile data, airtime, electricity, cable television, recharge PINs and examination PINs. By creating an account you
              accept these terms.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">2. Your account & wallet</h2>
            <p className="mt-1.5">
              You must provide accurate registration details and keep your password, transaction PIN and sessions secure. Wallet
              balances are held for the purpose of purchasing services and are not a bank deposit. You are responsible for activity
              under your account, including purchases made via WhatsApp or the Android application.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">3. KYC & reserved accounts</h2>
            <p className="mt-1.5">
              Identity verification (KYC) is required before a dedicated funding account is issued. Reserved accounts are provided
              through our payment partner, PayVessel. Transfers into your reserved account are credited to your wallet after
              confirmation. We may request additional information where required by law.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">4. Transactions, failures & refunds</h2>
            <p className="mt-1.5">
              Prices are displayed before purchase. When a provider declines a transaction, the platform may automatically retry an
              alternate provider. If all providers decline, or a provider cannot confirm delivery within our settlement window, the
              amount is refunded to your wallet automatically. Transactions delivered successfully are final; contact support for
              disputed deliveries with your transaction reference.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">5. PIN inventory</h2>
            <p className="mt-1.5">
              Recharge and examination PINs are unique inventory. Once a PIN is revealed to your account it cannot be returned or
              exchanged. Do not share PINs publicly; lost or exposed PINs cannot be replaced.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">6. Referrals & commissions</h2>
            <p className="mt-1.5">
              Referral commissions are governed by the rates configured on this platform. Self-referrals, fraudulent accounts and
              manipulated transactions do not qualify. We may adjust or reverse commissions arising from reversed or fraudulent
              transactions.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">7. Acceptable use</h2>
            <p className="mt-1.5">
              You may not use the platform for fraud, money laundering, resale of stolen data, or activity that violates Nigerian
              law or the terms of our service providers. Accounts may be suspended while investigations are conducted.
            </p>
          </section>
          <section>
            <h2 className="font-display text-[16px] font-bold text-ink-900">8. Contact</h2>
            <p className="mt-1.5">
              Questions? Email {tenant.supportEmail ?? 'support'} or chat with us on WhatsApp {tenant.whatsappNumber ?? ''}.
            </p>
          </section>
        </div>
      </article>
      <PublicFooter tenant={tenant} signedIn={Boolean(auth)} />
    </div>
  );
}
