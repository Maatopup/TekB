import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Gift,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  MessageCircle,
  Phone,
  Quote,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tv,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { commissionRules, plans, storefrontItems, supportContacts } from '@/db/schema';
import { resolveTenant } from '@/lib/tenant';
import { getAuth } from '@/lib/auth';
import { formatNaira } from '@/lib/money';
import { SERVICE_META, type ServiceType } from '@/lib/constants';
import { PublicHeader } from '@/components/public-header';
import { PublicFooter } from '@/components/public-footer';
import { PlanBoard } from '@/components/landing/plan-board';
import { Alert } from '@/components/ui';

export const dynamic = 'force-dynamic';

const serviceIcons: Record<ServiceType, React.ReactNode> = {
  DATA: <Wifi className="h-5 w-5" />,
  AIRTIME: <Phone className="h-5 w-5" />,
  ELECTRICITY: <Zap className="h-5 w-5" />,
  CABLE: <Tv className="h-5 w-5" />,
  RECHARGE_PIN: <KeyRound className="h-5 w-5" />,
  EXAM_PIN: <GraduationCap className="h-5 w-5" />,
};

export default async function HomePage() {
  const tenant = await resolveTenant();
  const auth = await getAuth();

  if (!tenant) {
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <div className="card max-w-md p-8 text-center">
          <h1 className="font-display text-xl font-bold">Platform not initialised</h1>
          <p className="mt-2 text-sm text-ink-500">Run <code className="code">npm run setup</code> to create the database and demo tenant.</p>
        </div>
      </main>
    );
  }

  const [dataPlans, items, contacts, rules] = await Promise.all([
    db
      .select()
      .from(plans)
      .where(and(eq(plans.tenantId, tenant.id), eq(plans.service, 'DATA'), eq(plans.isActive, true)))
      .orderBy(asc(plans.sortOrder)),
    db
      .select()
      .from(storefrontItems)
      .where(and(eq(storefrontItems.tenantId, tenant.id), eq(storefrontItems.isActive, true)))
      .orderBy(asc(storefrontItems.sortOrder))
      .limit(6),
    db
      .select()
      .from(supportContacts)
      .where(and(eq(supportContacts.tenantId, tenant.id), eq(supportContacts.isActive, true)))
      .orderBy(asc(supportContacts.sortOrder))
      .limit(3),
    db
      .select()
      .from(commissionRules)
      .where(and(eq(commissionRules.tenantId, tenant.id), eq(commissionRules.isActive, true))),
  ]);

  const settings = (tenant.settingsJson ?? {}) as Record<string, any>;
  const hero = settings.storefront ?? {};
  const announcement = hero.announcement as string | undefined;
  const bestRate = rules.length > 0 ? Math.max(...rules.map((r) => r.rateBps)) / 100 : 2;
  const signedIn = Boolean(auth);
  const wa = tenant.whatsappNumber?.replace(/\D/g, '');

  return (
    <div className="min-h-screen">
      {announcement ? (
        <div className="bg-ink-900 px-4 py-2 text-center text-[11.5px] font-medium text-white/90">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-accent" /> {announcement}
          </span>
        </div>
      ) : null}

      <PublicHeader tenantName={tenant.name} tenantLogoUrl={tenant.logoUrl} signedIn={signedIn} whatsappNumber={tenant.whatsappNumber} />

      {/* Hero */}
      <section className="relative overflow-hidden brand-glow">
        <div className="pointer-events-none absolute inset-0 hero-grid opacity-60" />
        <div className="container-page relative grid gap-12 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-20">
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white/80 px-3 py-1.5 text-[11.5px] font-semibold text-brand-800 shadow-sm">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand" />
              </span>
              Instant delivery · Automatic refunds · 24/7 self-service
            </div>

            <h1 className="mt-5 text-balance font-display text-[38px] font-extrabold leading-[1.06] tracking-[-0.03em] text-ink-950 sm:text-[52px] lg:text-[58px]">
              {hero.heroTitle ? (
                hero.heroTitle
              ) : (
                <>
                  Buy data, airtime & bills{' '}
                  <span className="gradient-text">before you blink.</span>
                </>
              )}
            </h1>

            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-ink-600 sm:text-[16px]">
              {hero.heroSubtitle ??
                'One secure wallet for MTN, Glo, Airtel and 9mobile data, airtime top-ups, electricity tokens, cable TV and instant exam PINs. Verified before you pay. Refunded automatically if a provider fails.'}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={signedIn ? '/dashboard' : '/register'} className="btn-primary btn-lg">
                {signedIn ? 'Open my dashboard' : 'Create free account'} <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="#prices" className="btn-outline btn-lg">
                See data prices <ChevronRight className="h-4 w-4" />
              </Link>
            </div>

            <dl className="mt-9 grid max-w-lg grid-cols-3 gap-4 border-t border-ink-200/80 pt-5">
              {[
                { label: 'Networks', value: '4' },
                { label: 'Bills & PINs', value: '10+' },
                { label: 'Wallet safety', value: '100%' },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="text-[10.5px] font-bold uppercase tracking-widest text-ink-400">{stat.label}</dt>
                  <dd className="mt-1 font-display text-[20px] font-extrabold text-ink-900">{stat.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Wallet visual */}
          <div className="relative mx-auto w-full max-w-[440px] animate-fade-up [animation-delay:120ms]">
            <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-br from-brand/15 via-transparent to-accent/15 blur-2xl" />
            <div className="relative overflow-hidden rounded-[28px] border border-white/60 bg-white p-4 shadow-lift">
              <div className="relative overflow-hidden rounded-2xl bg-ink-950 p-5 text-white">
                <div
                  className="absolute -right-10 -top-12 h-40 w-40 rounded-full opacity-40 blur-2xl"
                  style={{ background: tenant.primaryColor }}
                />
                <div className="relative flex items-start justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/50">Wallet balance</p>
                    <p className="mt-2 font-display text-[32px] font-extrabold tracking-tight">
                      {signedIn ? '₦ •••••' : '₦ 25,000'}
                    </p>
                    <p className="mt-1 text-[11px] text-white/50">Available for every service</p>
                  </div>
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/10">
                    <Wallet className="h-4.5 w-4.5" />
                  </span>
                </div>
                <div className="relative mt-6 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-brand">
                      <Zap className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[11px] font-semibold">Instant funding account</p>
                      <p className="text-[10px] text-white/50">Powered by PayVessel</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-white/15 px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-white/60">
                    KYC secured
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-4 gap-2">
                {(['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE'] as ServiceType[]).map((service) => (
                  <div key={service} className="rounded-xl border border-ink-100 bg-ink-50/60 p-2.5 text-center">
                    <span className="mx-auto grid h-7 w-7 place-items-center rounded-lg bg-white text-brand-700 shadow-sm">
                      {serviceIcons[service]}
                    </span>
                    <p className="mt-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-500">
                      {SERVICE_META[service].short}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-2">
                {[
                  { icon: <Wifi className="h-4 w-4" />, title: 'MTN 2GB · 0803•••4567', amount: '₦1,200', ok: true },
                  { icon: <Zap className="h-4 w-4" />, title: 'Ikeja Electric · Prepaid', amount: '₦5,000', ok: true },
                  { icon: <Tv className="h-4 w-4" />, title: 'DSTV Compact renewal', amount: '₦19,000', ok: true },
                ].map((row) => (
                  <div key={row.title} className="flex items-center gap-3 rounded-xl border border-ink-100 bg-white px-3 py-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600">{row.icon}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11.5px] font-semibold text-ink-800">{row.title}</p>
                      <p className="text-[10px] text-emerald-600">Delivered · auto-confirmed</p>
                    </div>
                    <p className="text-[11.5px] font-bold text-ink-800">{row.amount}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="absolute -bottom-5 -left-3 hidden items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2 shadow-lift sm:flex">
              <BadgeCheck className="h-4 w-4 text-emerald-600" />
              <span className="text-[10.5px] font-semibold text-ink-700">KYC-verified funding account</span>
            </div>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-y border-ink-200 bg-white">
        <div className="container-page grid gap-4 py-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: <ShieldCheck className="h-4 w-4" />, title: 'Bank-grade security', text: 'Encrypted sessions, RBAC & audit logs' },
            { icon: <Clock className="h-4 w-4" />, title: 'Seconds, not minutes', text: 'Real-time status from every provider' },
            { icon: <CheckCircle2 className="h-4 w-4" />, title: 'No charge on failure', text: 'Automatic failover and wallet refunds' },
            { icon: <Smartphone className="h-4 w-4" />, title: 'Web, Android & WhatsApp', text: 'Same account, same wallet everywhere' },
          ].map((item) => (
            <div key={item.title} className="flex items-start gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">{item.icon}</span>
              <div>
                <p className="text-[12.5px] font-semibold text-ink-900">{item.title}</p>
                <p className="text-[11.5px] text-ink-500">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Services */}
      <section id="services" className="scroll-mt-24">
        <div className="container-page py-16">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-700">Everything in one wallet</p>
            <h2 className="mt-2 font-display text-[28px] font-extrabold tracking-tight text-ink-950 sm:text-[34px]">
              Six services. Zero stress.
            </h2>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-600">
              Pay once into your wallet, then spend across data, airtime, power, TV and PINs. Every transaction is tracked with a reference you can share with support.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(SERVICE_META) as ServiceType[]).map((service) => {
              const meta = SERVICE_META[service];
              return (
                <Link
                  key={service}
                  href={signedIn ? meta.href : '/register'}
                  className="group card card-hover flex items-start gap-4 p-5"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 transition group-hover:bg-brand group-hover:text-white">
                    {serviceIcons[service]}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-[14.5px] font-bold text-ink-900">{meta.label}</h3>
                      <ArrowRight className="h-3.5 w-3.5 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
                    </div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">{meta.description}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Prices */}
      <section id="prices" className="scroll-mt-24 border-y border-ink-200 bg-white">
        <div className="container-page py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-700">Transparent pricing</p>
              <h2 className="mt-2 font-display text-[28px] font-extrabold tracking-tight text-ink-950 sm:text-[34px]">
                Data that doesn’t break the bank.
              </h2>
              <p className="mt-3 text-[14px] text-ink-600">
                Reseller-grade prices across all four networks. No hidden charges, no expiry games.
              </p>
            </div>
            <div className="rounded-xl bg-brand-50 px-4 py-3 text-[12px] text-brand-900">
              <span className="font-bold">Referral bonus:</span> earn up to {bestRate}% on every purchase your referrals make.
            </div>
          </div>

          <div className="mt-7">
            <PlanBoard
              signedIn={signedIn}
              plans={dataPlans.map((plan) => ({
                code: plan.code,
                network: plan.network,
                name: plan.name,
                size: plan.size,
                validity: plan.validity,
                price: plan.price,
              }))}
            />
          </div>
        </div>
      </section>

      {/* Storefront */}
      {items.length > 0 && tenant.storefrontEnabled ? (
        <section id="store" className="scroll-mt-24">
          <div className="container-page py-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-700">{tenant.name} store</p>
                <h2 className="mt-2 font-display text-[28px] font-extrabold tracking-tight text-ink-950 sm:text-[34px]">
                  Hand-picked deals
                </h2>
              </div>
              <Link href="/dashboard/store" className="btn-outline btn-sm">
                Visit store <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {items.map((item) => (
                <div key={item.id} className="card card-hover overflow-hidden">
                  <div className="relative flex h-28 items-center justify-center overflow-hidden bg-gradient-to-br from-brand-50 via-white to-accent/10">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-brand-700 shadow-sm">
                        {item.category === 'CABLE' ? <Tv className="h-5 w-5" /> : <Wifi className="h-5 w-5" />}
                      </span>
                    )}
                    {item.badge ? (
                      <span className="absolute left-3 top-3 rounded-full bg-ink-900 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                        {item.badge}
                      </span>
                    ) : null}
                  </div>
                  <div className="p-4">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-ink-400">{item.category}</p>
                    <h3 className="mt-1 line-clamp-1 font-display text-[14px] font-bold text-ink-900">{item.title}</h3>
                    <p className="mt-1 line-clamp-2 h-8 text-[11.5px] text-ink-500">{item.description}</p>
                    <div className="mt-3 flex items-center justify-between">
                      <div>
                        <span className="font-display text-[15px] font-extrabold text-ink-900">{formatNaira(item.price)}</span>
                        {item.compareAtPrice ? (
                          <span className="ml-1 text-[10.5px] text-ink-400 line-through">{formatNaira(item.compareAtPrice)}</span>
                        ) : null}
                      </div>
                      <Link href="/dashboard/store" className="btn-primary btn-sm">
                        Buy
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* How it works + referral */}
      <section id="how" className="scroll-mt-24 border-y border-ink-200 bg-ink-950 text-white">
        <div className="container-page py-16">
          <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-300">How it works</p>
              <h2 className="mt-2 font-display text-[28px] font-extrabold tracking-tight sm:text-[34px]">
                Fund once. Spend in seconds.
              </h2>
              <ol className="mt-7 space-y-5">
                {[
                  { title: 'Create your free account', text: 'Sign up with your email and Nigerian phone number. Your wallet is created instantly.' },
                  { title: 'Verify KYC & get an account number', text: 'Complete identity verification to unlock a dedicated bank account for automatic wallet funding.' },
                  { title: 'Buy any service', text: 'Choose a plan, confirm the verified customer details, and receive delivery in seconds — with automatic refunds if a provider fails.' },
                ].map((step, index) => (
                  <li key={step.title} className="flex gap-4">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 font-display text-[12px] font-bold text-white">
                      {index + 1}
                    </span>
                    <div>
                      <p className="font-display text-[14px] font-semibold">{step.title}</p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-white/60">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link href={signedIn ? '/dashboard/wallet' : '/register'} className="btn-primary mt-7">
                {signedIn ? 'Fund my wallet' : 'Get started'} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent">
                  <Gift className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-[15px] font-bold">Refer friends. Earn {bestRate}%.</p>
                  <p className="text-[12px] text-white/50">Automatic commissions on every qualifying transaction.</p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                {[
                  { icon: <LockKeyhole className="h-4 w-4" />, text: 'Unique referral link and code for every account' },
                  { icon: <CheckCircle2 className="h-4 w-4" />, text: 'Commission credited automatically to your wallet' },
                  { icon: <MessageCircle className="h-4 w-4" />, text: 'Track sign-ups, qualified referrals and earnings' },
                ].map((row) => (
                  <div key={row.text} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5 text-[12px] text-white/70">
                    <span className="text-brand-300">{row.icon}</span> {row.text}
                  </div>
                ))}
              </div>
              <Link href={signedIn ? '/dashboard/referrals' : '/register'} className="btn-outline mt-5 w-full border-white/15 bg-transparent text-white hover:bg-white/10">
                <Gift className="h-4 w-4" /> {signedIn ? 'View my referrals' : 'Create account & start earning'}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* WhatsApp */}
      <section className="container-page py-16">
        <div className="grid gap-8 rounded-3xl border border-ink-200 bg-white p-6 sm:p-9 lg:grid-cols-2 lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              <MessageCircle className="h-3.5 w-3.5" /> WhatsApp transactions
            </span>
            <h2 className="mt-4 font-display text-[26px] font-extrabold tracking-tight text-ink-950 sm:text-[32px]">
              Buy data on WhatsApp. No app download.
            </h2>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-600">
              Chat with our bot using the same wallet and account. New here? The bot shares the registration link first — then you can buy data, airtime, check balances and see receipts.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {wa ? (
                <a
                  href={`https://wa.me/${wa}?text=${encodeURIComponent('Hi, I want to buy data')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary"
                >
                  <MessageCircle className="h-4 w-4" /> Chat with the bot
                </a>
              ) : (
                <Link href={signedIn ? '/dashboard/support' : '/register'} className="btn-primary">
                  Get the WhatsApp link <ArrowRight className="h-4 w-4" />
                </Link>
              )}
              <Link href={signedIn ? '/dashboard/support' : '/register'} className="btn-outline">
                How it works
              </Link>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[340px] rounded-[28px] border border-ink-200 bg-[#e5ddd5] p-3 shadow-card">
            <div className="rounded-2xl bg-[#075E54] px-3 py-2.5 text-white">
              <p className="text-[12px] font-semibold">{tenant.name} Assistant</p>
              <p className="text-[9.5px] text-white/60">online · replies instantly</p>
            </div>
            <div className="space-y-2 p-2">
              <div className="ml-auto w-fit max-w-[85%] rounded-xl rounded-tr-sm bg-[#dcf8c6] px-3 py-2 text-[11.5px] text-ink-800 shadow-sm">
                Buy 2GB MTN
              </div>
              <div className="w-fit max-w-[88%] rounded-xl rounded-tl-sm bg-white px-3 py-2 text-[11.5px] text-ink-700 shadow-sm">
                Here are MTN plans 👇
                <div className="mt-1.5 space-y-0.5 text-[10.5px]">
                  <p>1. 500MB — {formatNaira(35000)}</p>
                  <p>2. 1GB — {formatNaira(70000)}</p>
                  <p>3. 2GB — {formatNaira(120000)}</p>
                </div>
              </div>
              <div className="ml-auto w-fit max-w-[85%] rounded-xl rounded-tr-sm bg-[#dcf8c6] px-3 py-2 text-[11.5px] text-ink-800 shadow-sm">
                3
              </div>
              <div className="w-fit max-w-[88%] rounded-xl rounded-tl-sm bg-white px-3 py-2 text-[11.5px] text-ink-700 shadow-sm">
                ✅ MTN 2GB delivered to 0803•••4567. Ref: DAT-9K2M.
                <br />
                Wallet: {formatNaira(2380000)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Support */}
      <section id="support" className="scroll-mt-24 border-t border-ink-200 bg-white">
        <div className="container-page grid gap-10 py-16 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-700">We’re here</p>
            <h2 className="mt-2 font-display text-[28px] font-extrabold tracking-tight text-ink-950 sm:text-[34px]">
              Real humans, right on WhatsApp.
            </h2>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-600">
              Need help with a transaction or a refund? Contact the right desk directly. Include your transaction reference for the fastest resolution.
            </p>
            <div className="mt-6 space-y-3">
              {contacts.map((contact) => (
                <div key={contact.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-200 p-4">
                  <div>
                    <p className="text-[13px] font-semibold text-ink-900">
                      {contact.label} {contact.isPrimary ? <span className="ml-1 text-[9px] font-bold uppercase tracking-wide text-brand-700">Primary</span> : null}
                    </p>
                    <p className="text-[12px] text-ink-500">{contact.name} · {contact.availability ?? 'Mon–Sat'}</p>
                  </div>
                  <div className="flex gap-2">
                    {contact.whatsappNumber ? (
                      <a
                        href={`https://wa.me/${contact.whatsappNumber.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-outline btn-sm text-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> Chat
                      </a>
                    ) : null}
                    {contact.email ? (
                      <a href={`mailto:${contact.email}`} className="btn-ghost btn-sm">
                        Email
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
              {contacts.length === 0 ? (
                <Alert tone="info" title="Support contacts are being updated">Please check back shortly or email {tenant.supportEmail}.</Alert>
              ) : null}
            </div>
          </div>

          <div className="space-y-3">
            {[
              {
                q: 'How does wallet funding work?',
                a: 'After KYC verification you receive a dedicated bank account number. Transfer any amount to it and your wallet is credited automatically — no card details needed.',
              },
              {
                q: 'What happens if a transaction fails?',
                a: 'The platform automatically retries another connected provider. If every provider declines, your wallet is refunded immediately and you receive a notification. Transactions that a provider cannot confirm are reconciled and refunded automatically.',
              },
              {
                q: 'Do you sell exam PINs?',
                a: 'Yes — WAEC, NECO, NABTEB and NBAIS result checker PINs are available for instant purchase. Each PIN is unique inventory and can only be sold once.',
              },
              {
                q: 'Can I use the same account on the Android app and WhatsApp?',
                a: 'Yes. The website, Android app and WhatsApp bot share the same account, wallet, transactions and providers.',
              },
              {
                q: 'Is my money safe?',
                a: 'Sessions are encrypted and revocable, sensitive data is encrypted at rest, every wallet movement has a ledger entry, and administrators act within tenant-scoped roles with full audit trails.',
              },
            ].map((faq) => (
              <details key={faq.q} className="group rounded-xl border border-ink-200 bg-white p-4 open:border-brand-200">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-ink-900">
                  {faq.q}
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-400 transition group-open:rotate-90" />
                </summary>
                <p className="mt-2 text-[12.5px] leading-relaxed text-ink-600">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="container-page pb-16">
        <div className="relative overflow-hidden rounded-3xl bg-ink-950 px-6 py-12 text-center text-white sm:px-12">
          <div className="pointer-events-none absolute inset-0 opacity-40" style={{ background: `radial-gradient(500px circle at 50% 0%, ${tenant.primaryColor}, transparent 70%)` }} />
          <div className="relative">
            <Quote className="mx-auto h-6 w-6 text-white/30" />
            <h2 className="mx-auto mt-4 max-w-xl text-balance font-display text-[26px] font-extrabold tracking-tight sm:text-[32px]">
              Your next data top-up shouldn’t take five minutes.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-[13.5px] text-white/60">
              Join {tenant.name} and get instant delivery, verified bill payments and a wallet that refunds you when things go wrong.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link href={signedIn ? '/dashboard' : '/register'} className="btn-primary">
                {signedIn ? 'Go to dashboard' : 'Create free account'} <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/login" className="btn-outline border-white/20 bg-transparent text-white hover:bg-white/10">
                I already have an account
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter tenant={tenant} signedIn={signedIn} />
    </div>
  );
}
