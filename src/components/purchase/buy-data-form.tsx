'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Phone, Wifi } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { NETWORKS, NETWORK_META, type Network } from '@/lib/constants';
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
}

export function BuyDataForm({
  plans,
  balance,
  defaultPhone,
  initialPlan,
}: {
  plans: PlanOption[];
  balance: number;
  defaultPhone: string;
  initialPlan?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const initial = plans.find((plan) => plan.code === initialPlan);
  const [network, setNetwork] = useState<Network>((initial?.network as Network) ?? 'MTN');
  const [selected, setSelected] = useState<PlanOption | null>(initial ?? null);
  const [phone, setPhone] = useState(defaultPhone);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const networks = useMemo(
    () => NETWORKS.filter((item) => plans.some((plan) => plan.network === item)),
    [plans],
  );
  const filtered = plans.filter((plan) => plan.network === network);

  function choose(plan: PlanOption) {
    setSelected(plan);
    setError(null);
  }

  async function pay() {
    if (!selected) return;
    if (!/^0[789][01]\d{8}$/.test(phone.trim())) {
      setError('Enter a valid 11-digit Nigerian phone number');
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
          recipient: phone.trim(),
          idempotencyKey,
          channel: 'WEB',
        },
      });
      setConfirming(false);
      setResult(data.result);
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
      if (data.result.status === 'SUCCESS') toast({ title: 'Data delivered', tone: 'success' });
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not complete the purchase';
      setError(message);
      toast({ title: 'Purchase failed', description: message, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto pb-1">
        {networks.map((item) => {
          const meta = NETWORK_META[item];
          const active = network === item;
          return (
            <button
              key={item}
              type="button"
              onClick={() => {
                setNetwork(item);
                setSelected(null);
                setError(null);
              }}
              className={cn(
                'flex min-w-[86px] flex-1 flex-col items-center gap-1 rounded-xl border px-3 py-3 transition',
                active ? 'border-ink-900 bg-ink-900 text-white shadow-sm' : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300',
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: meta.color }} />
              <span className="text-[12px] font-bold">{meta.label}</span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-ink-200 p-6 text-center text-[13px] text-ink-500">
          No plans available on this network right now.
        </p>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((plan) => {
            const active = selected?.code === plan.code;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => choose(plan)}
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
                <p className="font-display text-[16px] font-bold text-ink-900">{plan.size ?? plan.name}</p>
                <p className="mt-0.5 text-[11px] text-ink-500">{plan.validity ?? '30 days'} · {NETWORK_META[network].label}</p>
                <p className="mt-2.5 font-display text-[15px] font-extrabold text-brand-700">{formatNairaClient(plan.price)}</p>
              </button>
            );
          })}
        </div>
      )}

      {selected ? (
        <div className="mt-5 rounded-2xl border border-ink-200 bg-white p-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Recipient phone number" htmlFor="data-phone" error={error ?? undefined}>
              <Input
                id="data-phone"
                type="tel"
                inputMode="tel"
                placeholder="08031234567"
                icon={<Phone className="h-4 w-4" />}
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setError(null);
                }}
              />
            </Field>
            <Button onClick={() => setConfirming(true)} className="sm:mb-0" disabled={loading}>
              Buy {selected.size ?? selected.name} · {formatNairaClient(selected.price)}
            </Button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-400">
            <Wifi className="h-3 w-3" /> Delivered instantly. Failed orders are refunded automatically.
          </p>
        </div>
      ) : null}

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
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-white text-brand-700 shadow-sm"><Wifi className="h-4 w-4" /></span>
              <div>
                <p className="text-[13px] font-bold text-ink-900">{NETWORK_META[network].label} {selected.size ?? selected.name}</p>
                <p className="text-[11px] text-ink-500">{selected.validity ?? '30 days'} · {phone}</p>
              </div>
            </div>
            <ConfirmLine label="Plan" value={selected.name} />
            <ConfirmLine label="Recipient" value={phone} />
            <ConfirmLine label="Amount" value={formatNairaClient(selected.price)} />
            <BalanceAfter balance={balance} amount={selected.price} />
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
