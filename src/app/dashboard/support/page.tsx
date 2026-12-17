import Link from 'next/link';
import { and, asc, eq } from 'drizzle-orm';
import { Clock, Mail, MessageCircle, Phone, ShieldQuestion } from 'lucide-react';
import { db } from '@/db';
import { supportContacts } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getTenantOrThrow } from '@/lib/tenant';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Support' };

const FAQS = [
  {
    q: 'My transaction failed but my wallet was debited',
    a: 'Failed transactions are refunded automatically — usually within seconds. If the provider is still confirming, it shows as Processing and a refund is issued if it fails. Check your receipt before contacting us.',
  },
  {
    q: 'How do I fund my wallet?',
    a: 'Complete KYC, then generate your dedicated account number on the Wallet page. Transfer any amount from your bank app and your wallet is credited automatically.',
  },
  {
    q: 'Why do I need KYC?',
    a: 'Nigerian regulations require identity verification before a dedicated bank account can be issued. KYC also protects your wallet and raises your transaction limits.',
  },
  {
    q: 'I bought a PIN but did not save it',
    a: 'Purchased PINs are stored on your transaction receipt and can be viewed any time from your dashboard. Treat them like cash — they cannot be re-issued once revealed.',
  },
  {
    q: 'Can I use my account on WhatsApp?',
    a: 'Yes. Message our WhatsApp bot with the phone number registered on your account, then choose a service from the menu. Purchases use the same wallet.',
  },
];

export default async function SupportPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const tenant = await getTenantOrThrow();
  const contacts = await db
    .select()
    .from(supportContacts)
    .where(and(eq(supportContacts.tenantId, tenant.id), eq(supportContacts.isActive, true)))
    .orderBy(asc(supportContacts.sortOrder));

  return (
    <div>
      <PageHeader
        title="Help & support"
        description="Real humans, fast answers and a WhatsApp bot that can transact for you."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Support' }]}
      />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="relative overflow-hidden rounded-3xl bg-ink-950 p-6 text-white">
          <div className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full bg-emerald-500/20 blur-3xl" />
          <div className="relative">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300"><MessageCircle className="h-5 w-5" /></span>
            <h2 className="mt-3 font-display text-[22px] font-extrabold">Chat with us on WhatsApp</h2>
            <p className="mt-1.5 max-w-md text-[12px] leading-relaxed text-white/55">
              Check your balance, buy data, top up airtime and track orders — all from WhatsApp. You must message from the phone number on your account.
            </p>
            {tenant.whatsappNumber ? (
              <a
                href={`https://wa.me/${tenant.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I need help. My account email is ${auth.user.email}`)}`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-[12.5px] font-bold text-white hover:bg-emerald-400"
              >
                <MessageCircle className="h-4 w-4" /> Start WhatsApp chat
              </a>
            ) : (
              <p className="mt-4 text-[11.5px] text-white/50">WhatsApp support is being configured.</p>
            )}
            <p className="mt-3 inline-flex items-center gap-1.5 text-[10.5px] text-white/40">
              <Clock className="h-3 w-3" /> {tenant.settingsJson?.supportHours ?? 'Mon–Sat, 8:00am – 8:00pm WAT'}
            </p>
          </div>
        </div>

        <Card className="p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Contact channels</p>
          <div className="mt-3 space-y-2.5">
            {contacts.length === 0 ? (
              <div className="text-[12px] text-ink-500">
                <a href={`mailto:${tenant.supportEmail}`} className="font-semibold text-brand-700">{tenant.supportEmail}</a>
              </div>
            ) : (
              contacts.map((contact) => (
                <div key={contact.id} className="rounded-xl border border-ink-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12.5px] font-bold text-ink-900">{contact.label}</p>
                    {contact.isPrimary ? <span className="badge badge-brand !text-[9px]">Primary</span> : null}
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-ink-400">{contact.name} · {contact.department}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <a href={`https://wa.me/${contact.whatsappNumber.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1.5 text-[10.5px] font-semibold text-emerald-700">
                      <MessageCircle className="h-3 w-3" /> WhatsApp
                    </a>
                    {contact.phone ? (
                      <a href={`tel:${contact.phone}`} className="inline-flex items-center gap-1 rounded-lg bg-ink-100 px-2 py-1.5 text-[10.5px] font-semibold text-ink-700">
                        <Phone className="h-3 w-3" /> {contact.phone}
                      </a>
                    ) : null}
                    {contact.email ? (
                      <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-1 rounded-lg bg-ink-100 px-2 py-1.5 text-[10.5px] font-semibold text-ink-700">
                        <Mail className="h-3 w-3" /> Email
                      </a>
                    ) : null}
                  </div>
                  {contact.availability ? <p className="mt-1.5 text-[9.5px] text-ink-400">{contact.availability}</p> : null}
                </div>
              ))
            )}
          </div>
          <div className="mt-4 rounded-xl bg-ink-50 p-3 text-[11px] text-ink-500">
            Have a transaction reference? Open the receipt and tap <span className="font-semibold text-ink-700">Get help with this order</span> so we can see the details instantly.
          </div>
        </Card>
      </div>

      <section className="mt-6">
        <div className="mb-3 flex items-center gap-2">
          <ShieldQuestion className="h-4 w-4 text-brand-700" />
          <h2 className="font-display text-[15px] font-bold text-ink-900">Frequently asked questions</h2>
        </div>
        <div className="card divide-y divide-ink-100">
          {FAQS.map((faq) => (
            <details key={faq.q} className="group px-4 py-3.5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[12.5px] font-semibold text-ink-900">
                {faq.q}
                <span className="text-ink-400 transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-500">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <p className="mt-4 text-center text-[11px] text-ink-400">
        Still stuck? <Link href="/dashboard/transactions" className="font-semibold text-brand-700 hover:underline">Find your transaction</Link> or email {tenant.supportEmail}
      </p>
    </div>
  );
}
