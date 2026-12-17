'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Phone } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { NETWORKS, NETWORK_META, type Network } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from './purchase-result';

const PRESETS = [100, 200, 500, 1000, 2000, 5000, 10000];

export function BuyAirtimeForm({
  balance,
  defaultPhone,
}: {
  balance: number;
  defaultPhone: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [network, setNetwork] = useState<Network>('MTN');
  const [amount, setAmount] = useState('500');
  const [phone, setPhone] = useState(defaultPhone);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const amountNumber = Number(amount.replace(/,/g, ''));
  const amountKobo = Math.round((Number.isFinite(amountNumber) ? amountNumber : 0) * 100);

  function openConfirm() {
    if (!Number.isFinite(amountNumber) || amountNumber < 50 || amountNumber > 50000) {
      setError('Enter an amount between ₦50 and ₦50,000');
      return;
    }
    if (!/^0[789][01]\d{8}$/.test(phone.trim())) {
      setError('Enter a valid 11-digit Nigerian phone number');
      return;
    }
    setError(null);
    setConfirming(true);
  }

  async function pay() {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ result: PurchaseResultData }>('/api/transactions', {
        method: 'POST',
        json: {
          service: 'AIRTIME',
          network,
          recipient: phone.trim(),
          amount: amountNumber,
          idempotencyKey,
          channel: 'WEB',
        },
      });
      setConfirming(false);
      setResult(data.result);
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
      if (data.result.status === 'SUCCESS') toast({ title: 'Airtime delivered', tone: 'success' });
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not complete the purchase';
      setError(message);
      toast({ title: 'Airtime purchase failed', description: message, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_0.85fr]">
      <div>
        <p className="label">Choose network</p>
        <div className="grid grid-cols-4 gap-2">
          {NETWORKS.map((item) => {
            const meta = NETWORK_META[item];
            const active = network === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setNetwork(item)}
                className={cn(
                  'flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 transition',
                  active ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300',
                )}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: meta.color }} />
                <span className="text-[11px] font-bold">{meta.label}</span>
              </button>
            );
          })}
        </div>

        <Field label="Phone number" htmlFor="airtime-phone" className="mt-5">
          <Input
            id="airtime-phone"
            type="tel"
            inputMode="tel"
            placeholder="08031234567"
            icon={<Phone className="h-4 w-4" />}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>

        <Field label="Amount" htmlFor="airtime-amount" className="mt-4" hint="Minimum ₦50 · Maximum ₦50,000">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-display text-[16px] font-bold text-ink-400">₦</span>
            <input
              id="airtime-amount"
              inputMode="decimal"
              className="input pl-9 font-display text-[18px] font-bold"
              value={amount}
              onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, ''))}
            />
          </div>
        </Field>

        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(String(preset))}
              className={cn(
                'rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition',
                amountNumber === preset ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300',
              )}
            >
              ₦{preset.toLocaleString()}
            </button>
          ))}
        </div>

        {error ? <p className="mt-3 text-[12px] font-medium text-rose-600">{error}</p> : null}

        <Button onClick={openConfirm} className="mt-5 w-full" size="lg" disabled={amountKobo <= 0}>
          Continue · {formatNairaClient(amountKobo)}
        </Button>
      </div>

      <div className="rounded-2xl border border-ink-200 bg-ink-50/60 p-5">
        <p className="text-[11px] font-bold uppercase tracking-widest text-ink-400">Airtime summary</p>
        <div className="mt-3 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-ink-700 shadow-sm"><Phone className="h-5 w-5" /></span>
          <div>
            <p className="font-display text-[15px] font-bold text-ink-900">{NETWORK_META[network].label} airtime</p>
            <p className="text-[11.5px] text-ink-500">{phone || 'Enter a phone number'}</p>
          </div>
        </div>
        <div className="mt-4 space-y-2 border-t border-ink-200 pt-4 text-[12px]">
          <div className="flex justify-between"><span className="text-ink-500">Amount</span><span className="font-semibold">{formatNairaClient(amountKobo)}</span></div>
          <div className="flex justify-between"><span className="text-ink-500">Delivery</span><span className="font-semibold text-emerald-600">Instant</span></div>
          <div className="flex justify-between"><span className="text-ink-500">Wallet balance</span><span className="font-semibold">{formatNairaClient(balance)}</span></div>
        </div>
        <p className="mt-4 text-[11px] leading-relaxed text-ink-400">
          Airtime is delivered directly to the recipient number. Failed orders are reversed automatically.
        </p>
      </div>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Confirm airtime purchase"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={loading}>Cancel</Button>
            <Button onClick={pay} loading={loading}>Pay {formatNairaClient(amountKobo)}</Button>
          </>
        }
      >
        <ConfirmLine label="Network" value={NETWORK_META[network].label} />
        <ConfirmLine label="Recipient" value={phone} />
        <ConfirmLine label="Amount" value={formatNairaClient(amountKobo)} />
        <BalanceAfter balance={balance} amount={amountKobo} />
        {error ? <p className="mt-3 text-[12px] font-medium text-rose-600">{error}</p> : null}
      </Modal>

      <PurchaseResultModal result={result} onClose={() => setResult(null)} />
    </div>
  );
}
