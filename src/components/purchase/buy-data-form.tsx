'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ContactRound,
  Info,
  Loader2,
  Phone,
  RadioTower,
  Search,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { NETWORKS, NETWORK_META, type Network } from '@/lib/constants';
import { categoryOptions, categoryValue, detectNetwork, isValidNigerianPhone, normalizeNigerianPhone } from '@/lib/data-plans';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from './purchase-result';

export interface PlanOption {
  id: string;
  code: string;
  network: string;
  name: string;
  size: string | null;
  validity: string | null;
  price: number;
  metadata?: Record<string, unknown> | null;
}

interface ContactInfo {
  tel?: string[];
}

interface ContactsManager {
  select: (properties: string[], options?: { multiple?: boolean }) => Promise<ContactInfo[]>;
}

interface NetworkStatusItem {
  network: string;
  label: string;
  status: 'OPERATIONAL' | 'DEGRADED' | 'OUTAGE';
  successRate: number | null;
  sampleSize: number;
  message: string;
}

const NETWORK_PREFIXES = Object.fromEntries(
  NETWORKS.map((item) => [item, NETWORK_META[item].prefixes]),
) as Record<string, string[]>;

const NETWORK_STYLE: Record<Network, { card: string; wordmark: string; badge: string }> = {
  MTN: {
    card: 'border-[#E8B800] bg-[#FFCC00] text-[#111111]',
    wordmark: 'bg-white text-[#111111]',
    badge: 'bg-[#111111] text-[#FFCC00]',
  },
  AIRTEL: {
    card: 'border-[#C90000] bg-[#E40000] text-white',
    wordmark: 'bg-white text-[#E40000]',
    badge: 'bg-white text-[#E40000]',
  },
  GLO: {
    card: 'border-[#3F9A34] bg-[#55B947] text-white',
    wordmark: 'bg-white text-[#2F7A27]',
    badge: 'bg-white text-[#2F7A27]',
  },
  '9MOBILE': {
    card: 'border-ink-200 bg-white text-[#006B53]',
    wordmark: 'bg-[#006B53] text-white',
    badge: 'bg-[#006B53] text-white',
  },
};

function NetworkMark({ network }: { network: Network }) {
  const style = NETWORK_STYLE[network];
  if (network === 'MTN') {
    return <span className={cn('rounded-md px-1.5 py-0.5 font-display text-[13px] font-black italic tracking-tight', style.wordmark)}>MTN</span>;
  }
  if (network === 'AIRTEL') {
    return <span className={cn('rounded-md px-1.5 py-0.5 text-[13px] font-bold lowercase tracking-tight', style.wordmark)}>airtel</span>;
  }
  if (network === 'GLO') {
    return <span className={cn('rounded-md px-1.5 py-0.5 text-[14px] font-black lowercase tracking-tight', style.wordmark)}>glo</span>;
  }
  return (
    <span className="flex items-center gap-0.5 text-[13px] font-black lowercase tracking-tight">
      <span className="grid h-4 w-4 place-items-center rounded-full bg-[#006B53] text-[9px] text-white">9</span>
      mobile
    </span>
  );
}

export function BuyDataForm({
  plans: initialPlans,
  balance,
  defaultPhone,
  initialPlan,
  hasTransactionPin,
}: {
  plans: PlanOption[];
  balance: number;
  defaultPhone: string;
  initialPlan?: string;
  hasTransactionPin: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const initial = initialPlans.find((plan) => plan.code === initialPlan);

  const [plans, setPlans] = useState<PlanOption[]>(initialPlans);
  const [network, setNetwork] = useState<Network>((initial?.network as Network) ?? 'MTN');
  const [selected, setSelected] = useState<PlanOption | null>(initial ?? null);
  const [phone, setPhone] = useState(normalizeNigerianPhone(defaultPhone));
  const [category, setCategory] = useState<string>(initial ? categoryValue(initial) : '');
  const [planModal, setPlanModal] = useState(false);
  const [plansLoading, setPlansLoading] = useState(false);
  const [statusModal, setStatusModal] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statuses, setStatuses] = useState<NetworkStatusItem[] | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const networkPlans = useMemo(() => plans.filter((plan) => plan.network === network), [plans, network]);
  const categories = useMemo(() => categoryOptions(networkPlans), [networkPlans]);
  const visiblePlans = useMemo(
    () => networkPlans.filter((plan) => categoryValue(plan) === category),
    [networkPlans, category],
  );
  const availableNetworks = useMemo(
    () => NETWORKS.filter((item) => plans.some((plan) => plan.network === item)),
    [plans],
  );
  const activeCategory = categories.find((item) => item.value === category) ?? categories[0] ?? null;

  useEffect(() => {
    if (!categories.some((item) => item.value === category)) {
      setCategory(categories[0]?.value ?? '');
    }
  }, [categories, category]);

  // Refresh prices and availability from the live catalogue whenever the
  // network changes. The server-rendered list is the instant fallback.
  useEffect(() => {
    let cancelled = false;
    api<{ plans: Array<Record<string, unknown>> }>(`/api/catalog?service=DATA&network=${network}`)
      .then((data) => {
        if (cancelled || !Array.isArray(data.plans)) return;
        const fresh = data.plans
          .filter((plan) => plan.service === 'DATA' && plan.network === network)
          .map((plan) => ({
            id: String(plan.id),
            code: String(plan.code),
            network: String(plan.network),
            name: String(plan.name),
            size: plan.size ? String(plan.size) : null,
            validity: plan.validity ? String(plan.validity) : null,
            price: Number(plan.price),
            metadata: (plan.metadata as Record<string, unknown> | null) ?? null,
          }));
        setPlans((current) => [...current.filter((plan) => plan.network !== network), ...fresh]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [network]);

  function chooseNetwork(next: Network) {
    setNetwork(next);
    setSelected(null);
    setError(null);
  }

  function chooseCategory(next: string) {
    setCategory(next);
    setSelected(null);
    setError(null);
  }

  function selectPlan(plan: PlanOption) {
    setSelected(plan);
    setError(null);
    setPlanModal(false);
  }

  async function openPlanModal() {
    setPlanModal(true);
    setPlansLoading(true);
    try {
      const data = await api<{ plans: Array<Record<string, unknown>> }>(`/api/catalog?service=DATA&network=${network}`);
      const fresh = data.plans
        .filter((plan) => plan.service === 'DATA' && plan.network === network)
        .map((plan) => ({
          id: String(plan.id),
          code: String(plan.code),
          network: String(plan.network),
          name: String(plan.name),
          size: plan.size ? String(plan.size) : null,
          validity: plan.validity ? String(plan.validity) : null,
          price: Number(plan.price),
          metadata: (plan.metadata as Record<string, unknown> | null) ?? null,
        }));
      if (fresh.length) setPlans((current) => [...current.filter((plan) => plan.network !== network), ...fresh]);
    } catch {
      /* keep the already loaded catalogue */
    } finally {
      setPlansLoading(false);
    }
  }

  async function openStatus() {
    setStatusModal(true);
    if (statuses) return;
    setStatusLoading(true);
    setStatusError(null);
    try {
      const data = await api<{ networks: NetworkStatusItem[] }>('/api/network-status');
      setStatuses(data.networks);
    } catch (err) {
      setStatusError(err instanceof ApiClientError ? err.message : 'Could not check network status');
    } finally {
      setStatusLoading(false);
    }
  }

  async function pickContact() {
    const manager = (navigator as Navigator & { contacts?: ContactsManager }).contacts;
    if (!manager?.select) {
      toast({
        title: 'Contact picker unavailable',
        description: 'This browser does not support the contact picker. Type the number instead.',
        tone: 'info',
      });
      return;
    }
    try {
      const contacts = await manager.select(['tel'], { multiple: false });
      const raw = contacts?.[0]?.tel?.[0];
      if (!raw) return;
      const next = normalizeNigerianPhone(raw);
      setPhone(next);
      setError(null);
      const detected = detectNetwork(next, NETWORK_PREFIXES);
      if (detected && availableNetworks.includes(detected as Network)) {
        setNetwork(detected as Network);
        setSelected(null);
      }
      toast({ title: 'Number selected', description: next, tone: 'success' });
    } catch {
      /* the user dismissed the picker */
    }
  }

  function validate(): string | null {
    if (!selected) return 'Select a data plan to continue';
    if (!activeCategory) return 'Select a data category';
    if (!isValidNigerianPhone(phone)) return 'Enter a valid 11-digit Nigerian phone number';
    const detected = detectNetwork(phone, NETWORK_PREFIXES);
    if (detected && detected !== network) {
      return `This number looks like a ${NETWORK_META[detected as Network]?.label ?? detected} line. Select the matching network.`;
    }
    if (!detected) return 'We could not recognise this number. Check it and try again';
    if (selected.network !== network) return 'The selected plan does not match this network';
    if (balance < selected.price) return 'Insufficient wallet balance. Fund your wallet to continue';
    return null;
  }

  function openConfirmation() {
    const message = validate();
    if (message) {
      setError(message);
      toast({ title: 'Check your order', description: message, tone: 'error' });
      return;
    }
    setError(null);
    setPin('');
    setConfirming(true);
  }

  async function pay() {
    if (!selected) return;
    const message = validate();
    if (message) {
      setError(message);
      return;
    }
    if (hasTransactionPin && !/^\d{4}$/.test(pin)) {
      setError('Enter your 4-digit transaction PIN');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ result: PurchaseResultData }>('/api/transactions', {
        method: 'POST',
        json: {
          service: 'DATA',
          planCode: selected.code,
          recipient: normalizeNigerianPhone(phone),
          idempotencyKey,
          channel: 'WEB',
          ...(hasTransactionPin ? { transactionPin: pin } : {}),
        },
      });
      setConfirming(false);
      setResult(data.result);
      setIdempotencyKey(crypto.randomUUID());
      setPin('');
      router.refresh();
      if (data.result.status === 'SUCCESS') toast({ title: 'Data delivered', tone: 'success' });
      else if (data.result.status === 'PROCESSING' || data.result.status === 'PENDING') {
        toast({ title: 'Order is processing', description: 'We will notify you when it completes.', tone: 'info' });
      }
    } catch (err) {
      const messageText = err instanceof ApiClientError ? err.message : 'Could not complete the purchase';
      setError(messageText);
      toast({ title: 'Purchase failed', description: messageText, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  const insufficient = Boolean(selected && balance < selected.price);

  return (
    <div className="mx-auto w-full max-w-xl">
      <section>
        <p className="text-center text-[13px] font-semibold uppercase tracking-[0.18em] text-ink-500">Select Network</p>
        <div className="mt-3 grid grid-cols-4 gap-2.5">
          {NETWORKS.map((item) => {
            const active = network === item;
            const style = NETWORK_STYLE[item];
            return (
              <button
                key={item}
                type="button"
                onClick={() => chooseNetwork(item)}
                aria-pressed={active}
                className={cn(
                  'relative flex h-[82px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 shadow-sm transition duration-150 active:scale-[0.98]',
                  style.card,
                  active ? 'border-brand-600 ring-2 ring-brand-500/25 ring-offset-2' : 'hover:-translate-y-0.5 hover:shadow-md',
                )}
              >
                <NetworkMark network={item} />
                <span className="text-[10px] font-bold uppercase tracking-wide opacity-80">{NETWORK_META[item].label}</span>
                {active ? (
                  <span className={cn('absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full shadow', style.badge)}>
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <button
        type="button"
        onClick={pickContact}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white py-3 text-[12.5px] font-bold text-ink-800 shadow-sm transition hover:border-brand-300 hover:bg-brand-50/40 active:scale-[0.995]"
      >
        <ContactRound className="h-4 w-4 text-brand-700" />
        Select From Contact
      </button>

      <div className="mt-5">
        <label htmlFor="data-phone" className="label">Phone Number</label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400">
            <Phone className="h-4 w-4" />
          </span>
          <input
            id="data-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Phone Number"
            value={phone}
            onChange={(event) => {
              setPhone(normalizeNigerianPhone(event.target.value));
              setError(null);
            }}
            className={cn('input input-icon pr-12', error && !selected ? 'border-rose-300' : undefined)}
          />
          <button
            type="button"
            onClick={pickContact}
            aria-label="Choose from contacts"
            className="absolute right-2.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-brand-700 transition hover:bg-brand-50"
          >
            <ContactRound className="h-[18px] w-[18px]" />
          </button>
        </div>
        {phone.length === 11 ? (
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-500">
            <Smartphone className="h-3 w-3" />
            {detectNetwork(phone, NETWORK_PREFIXES)
              ? `${NETWORK_META[detectNetwork(phone, NETWORK_PREFIXES) as Network]?.label ?? ''} number detected`
              : 'Number not recognised'}
          </p>
        ) : null}
      </div>

      <div className="mt-4">
        <label htmlFor="data-category" className="label">Data Category &amp; Validity</label>
        <div className="relative">
          <select
            id="data-category"
            className="select appearance-none pr-10"
            value={category}
            onChange={(event) => chooseCategory(event.target.value)}
            disabled={!categories.length}
          >
            {categories.length ? (
              categories.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))
            ) : (
              <option value="">SME 7 DAYS</option>
            )}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        </div>
      </div>

      <button
        type="button"
        onClick={openPlanModal}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ink-200 bg-white py-3.5 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-900 transition hover:border-brand-400 hover:bg-brand-50/30 active:scale-[0.995]"
      >
        <Search className="h-4 w-4" />
        Select Data Plans
      </button>

      {selected ? (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-brand-700 shadow-sm">
            <RadioTower className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-extrabold text-ink-950">
              {selected.size ?? selected.name} · {activeCategory?.label ?? 'Data'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-500">
              {selected.validity ?? '30 days'} · {formatNairaClient(selected.price)}
            </p>
          </div>
          <button type="button" onClick={openPlanModal} className="text-[11px] font-bold text-brand-700 hover:underline">
            Change
          </button>
        </div>
      ) : null}

      <button
        type="button"
        onClick={openStatus}
        className="mt-4 flex w-full items-center gap-3 rounded-xl border border-ink-200 bg-ink-50/40 p-4 text-left transition hover:border-ink-300 hover:bg-ink-50"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-brand-700 shadow-sm">
          <RadioTower className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold text-ink-900">View Network Status</span>
          <span className="mt-0.5 block text-[11px] text-ink-500">Check Network Status Before Purchase</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-ink-400" />
      </button>

      {error ? (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700" role="alert">
          {error}
        </div>
      ) : null}

      {insufficient && selected ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] text-amber-900">
          <span className="flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5" /> Wallet balance is too low for this plan.</span>
          <Link href="/dashboard/wallet" className="shrink-0 font-bold text-brand-700 hover:underline">Fund wallet</Link>
        </div>
      ) : null}

      <Button
        type="button"
        size="lg"
        onClick={openConfirmation}
        disabled={loading || insufficient}
        className="mt-5 h-14 w-full text-[15px] font-extrabold uppercase tracking-[0.08em] shadow-brand"
      >
        Purchase
      </Button>

      <p className="mt-3 flex items-center justify-center gap-1.5 text-[10.5px] text-ink-400">
        <ShieldCheck className="h-3.5 w-3.5" /> Secure checkout · Failed orders are refunded automatically
      </p>

      <Modal
        open={planModal}
        onClose={() => setPlanModal(false)}
        title="Select data plan"
        description={`${NETWORK_META[network].label} · ${activeCategory?.label ?? 'All plans'}`}
        size="lg"
        footer={<Button variant="outline" onClick={() => setPlanModal(false)}>Close</Button>}
      >
        {plansLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading plans…
          </div>
        ) : visiblePlans.length === 0 ? (
          <div className="rounded-xl border border-dashed border-ink-200 p-8 text-center text-[12.5px] text-ink-500">
            No plans available in this category. Choose another category.
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {visiblePlans.map((plan) => {
              const active = selected?.code === plan.code;
              return (
                <button
                  key={`${plan.id}-${plan.code}`}
                  type="button"
                  onClick={() => selectPlan(plan)}
                  className={cn(
                    'relative rounded-xl border p-4 text-left transition',
                    active
                      ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/15'
                      : 'border-ink-200 bg-white hover:border-brand-300 hover:shadow-sm',
                  )}
                >
                  {active ? (
                    <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-brand text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  ) : null}
                  <p className="font-display text-[16px] font-extrabold text-ink-950">{plan.size ?? plan.name}</p>
                  <p className="mt-0.5 text-[11px] text-ink-500">{plan.validity ?? '30 days'}</p>
                  <p className="mt-2.5 font-display text-[15px] font-extrabold text-brand-700">{formatNairaClient(plan.price)}</p>
                  <p className="mt-1 truncate text-[10.5px] text-ink-400">{plan.name}</p>
                </button>
              );
            })}
          </div>
        )}
      </Modal>

      <Modal
        open={statusModal}
        onClose={() => setStatusModal(false)}
        title="Network status"
        description="Live success rates from the last two hours."
        footer={<Button variant="outline" onClick={() => setStatusModal(false)}>Close</Button>}
      >
        {statusLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking networks…
          </div>
        ) : statusError ? (
          <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700">{statusError}</p>
        ) : (
          <div className="space-y-2.5">
            {(statuses ?? []).map((item) => (
              <div key={item.network} className="flex items-start gap-3 rounded-xl border border-ink-200 p-3">
                <span
                  className={cn(
                    'mt-1 h-2.5 w-2.5 shrink-0 rounded-full',
                    item.status === 'OPERATIONAL' ? 'bg-emerald-500' : item.status === 'DEGRADED' ? 'bg-amber-500' : 'bg-rose-500',
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12.5px] font-bold text-ink-900">{item.label}</p>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide',
                        item.status === 'OPERATIONAL'
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.status === 'DEGRADED'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700',
                      )}
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-500">{item.message}</p>
                  {item.successRate !== null ? (
                    <p className="mt-1 text-[10px] text-ink-400">{item.successRate}% success · {item.sampleSize} recent orders</p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Confirm data purchase"
        description="Check the details before we debit your wallet."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={loading}>Cancel</Button>
            <Button onClick={pay} loading={loading}>
              {loading ? 'Processing…' : `Pay ${selected ? formatNairaClient(selected.price) : ''}`}
            </Button>
          </>
        }
      >
        {selected ? (
          <div>
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-ink-50 p-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-white text-brand-700 shadow-sm">
                <RadioTower className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[13px] font-bold text-ink-900">
                  {NETWORK_META[network].label} {selected.size ?? selected.name}
                </p>
                <p className="text-[11px] text-ink-500">{selected.validity ?? '30 days'} · {phone}</p>
              </div>
            </div>
            <ConfirmLine label="Category" value={activeCategory?.label ?? '—'} />
            <ConfirmLine label="Plan" value={selected.name} />
            <ConfirmLine label="Recipient" value={phone} />
            <ConfirmLine label="Amount" value={formatNairaClient(selected.price)} />
            <BalanceAfter balance={balance} amount={selected.price} />
            {hasTransactionPin ? (
              <Field label="Transaction PIN" htmlFor="data-pin" className="mt-3">
                <Input
                  id="data-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="off"
                  placeholder="4-digit PIN"
                  value={pin}
                  onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </Field>
            ) : null}
            {error ? <p className="mt-3 text-[12px] font-medium text-rose-600">{error}</p> : null}
          </div>
        ) : null}
      </Modal>

      <PurchaseResultModal result={result} onClose={() => setResult(null)} />
      {loading ? (
        <span className="sr-only" role="status"><Loader2 className="h-3 w-3 animate-spin" /> Processing</span>
      ) : null}
    </div>
  );
}
