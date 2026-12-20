'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Building2, Check, ChevronRight, KeyRound, Loader2, PackageOpen, Printer, ShieldCheck, Wallet } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { NETWORKS, NETWORK_META, type Network } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { NETWORK_STYLE, NetworkMark } from './network-mark';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from './purchase-result';

export interface RechargePinOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
  faceValue: number;
  price: number;
  stock: number;
  source: string;
  network: string;
}

function productNetwork(product: RechargePinOption): Network | null {
  const value = product.network.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return NETWORKS.find((network) => network.replace(/[^A-Z0-9]/g, '') === value) ?? null;
}

export function BuyRechargePinForm({
  products,
  balance,
  hasTransactionPin,
}: {
  products: RechargePinOption[];
  balance: number;
  hasTransactionPin: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const availableNetworks = useMemo(
    () => NETWORKS.filter((network) => products.some((product) => productNetwork(product) === network)),
    [products],
  );
  const [network, setNetwork] = useState<Network>(availableNetworks[0] ?? 'MTN');
  const [selected, setSelected] = useState<RechargePinOption | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const networkProducts = useMemo(
    () =>
      products
        .filter((product) => productNetwork(product) === network)
        .sort((a, b) => a.faceValue - b.faceValue || a.price - b.price),
    [network, products],
  );

  function chooseNetwork(next: Network) {
    setNetwork(next);
    setSelected(null);
    setError(null);
  }

  function chooseProduct(product: RechargePinOption) {
    if (product.source === 'MANUAL' && product.stock <= 0) {
      setError('This PIN is out of stock. Choose another amount.');
      return;
    }
    setSelected(product);
    setError(null);
  }

  function validate(): string | null {
    if (!selected) return 'Select a PIN amount to continue';
    if (selected.source === 'MANUAL' && selected.stock <= 0) return 'This PIN is out of stock. Choose another amount.';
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
          service: 'RECHARGE_PIN',
          pinProductId: selected.id,
          ...(businessName.trim() ? { businessName: businessName.trim() } : {}),
          idempotencyKey,
          channel: 'WEB',
          ...(hasTransactionPin ? { transactionPin: pin } : {}),
        },
      });
      setConfirming(false);
      setSelected(null);
      setResult(data.result);
      setIdempotencyKey(crypto.randomUUID());
      setPin('');
      router.refresh();
      toast({ title: 'Recharge PIN purchased', description: 'Save the PIN — it cannot be re-issued.', tone: 'success' });
    } catch (err) {
      const messageText = err instanceof ApiClientError ? err.message : 'Could not complete the purchase';
      setError(messageText);
      toast({ title: 'Purchase failed', description: messageText, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  if (products.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-ink-200 p-10 text-center">
        <PackageOpen className="mx-auto h-8 w-8 text-ink-300" />
        <p className="mt-3 text-[13px] font-semibold text-ink-700">No recharge PINs available</p>
        <p className="mt-1 text-[12px] text-ink-500">New PIN denominations are added regularly. Check back soon.</p>
      </div>
    );
  }

  const insufficient = Boolean(selected && balance < selected.price);
  const selectedOut = Boolean(selected && selected.source === 'MANUAL' && selected.stock <= 0);

  return (
    <div>
      <section>
        <p className="text-center text-[13px] font-semibold uppercase tracking-[0.18em] text-ink-500">Select Network</p>
        <div className="mt-3 grid grid-cols-4 gap-2.5">
          {NETWORKS.map((item) => {
            const active = network === item;
            const available = availableNetworks.includes(item);
            const style = NETWORK_STYLE[item];
            return (
              <button
                key={item}
                type="button"
                onClick={() => chooseNetwork(item)}
                disabled={!available}
                aria-pressed={active}
                className={cn(
                  'relative flex h-[82px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 shadow-sm transition duration-150 active:scale-[0.98]',
                  style.card,
                  active ? 'border-brand-600 ring-2 ring-brand-500/25 ring-offset-2' : 'hover:-translate-y-0.5 hover:shadow-md',
                  !available && 'cursor-not-allowed opacity-35 grayscale hover:translate-y-0 hover:shadow-sm',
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

      <div className="mt-6 flex items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-ink-500">Select Amount</p>
          <p className="mt-1 text-[11px] text-ink-400">Choose a {NETWORK_META[network].label} recharge PIN denomination.</p>
        </div>
        <span className="shrink-0 rounded-full bg-ink-100 px-2.5 py-1 text-[10.5px] font-semibold text-ink-600">
          {networkProducts.length} option{networkProducts.length === 1 ? '' : 's'}
        </span>
      </div>

      {networkProducts.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-ink-200 p-8 text-center text-[12px] text-ink-500">
          No recharge PINs are available on this network right now.
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {networkProducts.map((product) => {
            const active = selected?.id === product.id;
            const out = product.source === 'MANUAL' && product.stock <= 0;
            const saving = Math.max(0, product.faceValue - product.price);
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => chooseProduct(product)}
                disabled={out}
                aria-pressed={active}
                className={cn(
                  'relative flex flex-col rounded-xl border p-3.5 text-left transition duration-150',
                  active
                    ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/15'
                    : 'border-ink-200 bg-white hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-sm',
                  out && 'cursor-not-allowed opacity-55 hover:translate-y-0',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={cn('grid h-8 w-8 place-items-center rounded-lg', active ? 'bg-white text-brand-700' : 'bg-ink-50 text-ink-500')}>
                    <KeyRound className="h-4 w-4" />
                  </span>
                  <span className={cn('badge !text-[9px]', out ? 'badge-danger' : 'badge-success')}>
                    {out ? 'Out' : product.source === 'MANUAL' ? `${product.stock} left` : 'Instant'}
                  </span>
                </div>
                <p className="mt-2.5 font-display text-[20px] font-extrabold leading-none tracking-tight text-ink-950">
                  {formatNairaClient(product.faceValue)}
                </p>
                <p className="mt-1 text-[9.5px] font-semibold uppercase tracking-wider text-ink-400">Face value</p>
                <div className="mt-2.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                  <span className="text-[12px] font-bold text-brand-700">{formatNairaClient(product.price)}</span>
                  {saving > 0 ? <span className="text-[10px] text-ink-400 line-through">{formatNairaClient(product.faceValue)}</span> : null}
                </div>
                {saving > 0 ? <p className="mt-0.5 text-[10px] font-semibold text-emerald-600">Save {formatNairaClient(saving)}</p> : null}
              </button>
            );
          })}
        </div>
      )}

      {selected ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-brand-700 shadow-sm">
            <KeyRound className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-extrabold text-ink-950">{selected.name}</p>
            <p className="mt-0.5 text-[11px] text-ink-500">
              Face value {formatNairaClient(selected.faceValue)} · You pay {formatNairaClient(selected.price)}
            </p>
          </div>
          <button type="button" onClick={() => setSelected(null)} className="text-[11px] font-bold text-brand-700 hover:underline">
            Change
          </button>
        </div>
      ) : null}

      <Field
        label="Business name on card"
        htmlFor="recharge-business-name"
        className="mt-4"
        hint="Optional. Printed at the top of the recharge card. Leave blank to show your account name."
      >
        <Input
          id="recharge-business-name"
          type="text"
          maxLength={80}
          autoComplete="organization"
          placeholder="e.g. Adaeze Digital Services"
          icon={<Building2 className="h-4 w-4" />}
          value={businessName}
          onChange={(event) => setBusinessName(event.target.value)}
        />
      </Field>

      <Link
        href="/dashboard/pins/cards"
        className="mt-3 flex items-center gap-3 rounded-xl border border-ink-200 bg-white px-4 py-3 transition hover:border-brand-300 hover:bg-brand-50/30"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <Printer className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-bold text-ink-900">Merge &amp; print saved PIN cards</span>
          <span className="block text-[10.5px] text-ink-500">Select several PINs or print with a 58mm mini printer.</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-ink-400" />
      </Link>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-ink-200 bg-ink-50/40 px-4 py-3">
        <span className="flex items-center gap-2 text-[11.5px] text-ink-500"><Wallet className="h-3.5 w-3.5" /> Wallet balance</span>
        <span className="text-[12.5px] font-bold text-ink-900">{formatNairaClient(balance)}</span>
      </div>

      {error ? (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700" role="alert">
          {error}
        </div>
      ) : null}

      {insufficient && selected ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] text-amber-900">
          <span className="flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5" /> Wallet balance is too low for this PIN.</span>
          <Link href="/dashboard/wallet" className="shrink-0 font-bold text-brand-700 hover:underline">Fund wallet</Link>
        </div>
      ) : null}

      <Button
        type="button"
        size="lg"
        onClick={openConfirmation}
        disabled={loading || insufficient || selectedOut}
        className="mt-5 h-14 w-full text-[15px] font-extrabold uppercase tracking-[0.08em] shadow-brand"
      >
        Purchase
      </Button>

      <p className="mt-3 flex items-center justify-center gap-1.5 text-[10.5px] text-ink-400">
        <ShieldCheck className="h-3.5 w-3.5" /> Secure checkout · PINs are revealed instantly after payment
      </p>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Confirm recharge PIN purchase"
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
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[13px] font-bold text-ink-900">{selected.name}</p>
                <p className="text-[11px] text-ink-500">{NETWORK_META[network].label} · {formatNairaClient(selected.faceValue)} face value</p>
              </div>
            </div>
            <ConfirmLine label="Product" value={selected.name} />
            <ConfirmLine label="Quantity" value="1" />
            {businessName.trim() ? <ConfirmLine label="Business name" value={businessName.trim()} /> : null}
            <ConfirmLine label="Face value" value={formatNairaClient(selected.faceValue)} />
            <ConfirmLine label="Amount" value={formatNairaClient(selected.price)} />
            <BalanceAfter balance={balance} amount={selected.price} />
            {hasTransactionPin ? (
              <Field label="Transaction PIN" htmlFor="recharge-pin" className="mt-3">
                <Input
                  id="recharge-pin"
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
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              Treat PINs like cash. Once revealed they cannot be reversed, refunded or re-issued.
            </p>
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
