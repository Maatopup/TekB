'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, Search, Zap } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from './purchase-result';
import { VerifiedCustomerCard } from './verify-customer';
import type { BillerOption, CustomerVerificationData } from './types';

const PRESETS = [1000, 2000, 5000, 10000, 20000, 50000];

export function BuyElectricityForm({
  billers,
  balance,
  hasTransactionPin,
}: {
  billers: BillerOption[];
  balance: number;
  hasTransactionPin: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [billerCode, setBillerCode] = useState(billers[0]?.code ?? '');
  const [meterType, setMeterType] = useState('PREPAID');
  const [meter, setMeter] = useState('');
  const [verification, setVerification] = useState<CustomerVerificationData | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [amount, setAmount] = useState('5000');
  const [pin, setPin] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const biller = billers.find((item) => item.code === billerCode);
  const amountNumber = Number(amount.replace(/,/g, ''));
  const amountKobo = Math.round((Number.isFinite(amountNumber) ? amountNumber : 0) * 100);

  function resetVerification() {
    setVerification(null);
    setVerifyError(null);
  }

  async function verify() {
    setVerifyError(null);
    if (!/^\d{6,20}$/.test(meter.trim())) {
      setVerifyError('Enter a valid meter number (6–20 digits)');
      return;
    }
    setVerifying(true);
    try {
      const data = await api<{ verification: CustomerVerificationData }>('/api/services/verify', {
        method: 'POST',
        json: { service: 'ELECTRICITY', billerCode, recipient: meter.trim(), meterType },
      });
      setVerification(data.verification);
      toast({ title: 'Meter verified', description: data.verification.customerName, tone: 'success' });
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Verification failed';
      setVerifyError(message);
    } finally {
      setVerifying(false);
    }
  }

  function openConfirm() {
    if (!verification) {
      setVerifyError('Verify the meter number first');
      return;
    }
    if (amountNumber < 100 || amountNumber > 500000) {
      setError('Enter an amount between ₦100 and ₦500,000');
      return;
    }
    setError(null);
    setConfirming(true);
  }

  async function pay() {
    if (!verification) return;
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
          service: 'ELECTRICITY',
          billerCode,
          recipient: meter.trim(),
          meterType,
          amount: amountNumber,
          verificationToken: verification.verificationToken,
          recipientName: verification.customerName,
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
      if (data.result.status === 'SUCCESS') toast({ title: 'Electricity purchased', tone: 'success' });
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not complete the payment';
      setError(message);
      toast({ title: 'Payment failed', description: message, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_0.8fr]">
      <div>
        <Field label="Electricity provider" htmlFor="biller">
          <Select
            id="biller"
            value={billerCode}
            onChange={(event) => {
              setBillerCode(event.target.value);
              resetVerification();
            }}
          >
            {billers.map((item) => (
              <option key={item.code} value={item.code}>{item.name}</option>
            ))}
          </Select>
        </Field>

        <div className="mt-4">
          <p className="label">Meter type</p>
          <div className="flex gap-2">
            {['PREPAID', 'POSTPAID'].map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setMeterType(type);
                  resetVerification();
                }}
                className={cn(
                  'flex-1 rounded-xl border px-3 py-2.5 text-[12.5px] font-semibold transition',
                  meterType === type ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-600',
                )}
              >
                {type === 'PREPAID' ? 'Prepaid (token)' : 'Postpaid (bill)'}
              </button>
            ))}
          </div>
        </div>

        <Field label={meterType === 'PREPAID' ? 'Meter number' : 'Account / meter number'} htmlFor="meter" className="mt-4" error={verifyError ?? undefined}>
          <div className="flex gap-2">
            <Input
              id="meter"
              inputMode="numeric"
              placeholder="e.g. 04123456789"
              value={meter}
              onChange={(event) => {
                setMeter(event.target.value.replace(/[^0-9]/g, ''));
                resetVerification();
              }}
            />
            <Button onClick={verify} loading={verifying} variant="dark" icon={!verifying ? <Search className="h-4 w-4" /> : undefined}>
              Verify
            </Button>
          </div>
        </Field>

        {verification ? (
          <div className="mt-4">
            <VerifiedCustomerCard verification={verification} onReset={resetVerification} />
          </div>
        ) : null}

        <Field label="Amount" htmlFor="electricity-amount" className="mt-4" hint="Minimum ₦100 · Maximum ₦500,000">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-display text-[16px] font-bold text-ink-400">₦</span>
            <input
              id="electricity-amount"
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

        <Button onClick={openConfirm} className="mt-5 w-full" size="lg" disabled={!verification}>
          {verification ? `Pay ${formatNairaClient(amountKobo)}` : 'Verify meter to continue'}
          {verification ? <ArrowRight className="h-4 w-4" /> : <Loader2 className="h-4 w-4 opacity-0" />}
        </Button>
      </div>

      <div className="rounded-2xl border border-ink-200 bg-ink-50/60 p-5">
        <p className="text-[11px] font-bold uppercase tracking-widest text-ink-400">How prepaid works</p>
        <ol className="mt-3 space-y-3 text-[12px] text-ink-600">
          {['Select your disco and meter type', 'We verify the meter and show the registered customer', 'Confirm the name, enter an amount and pay', 'Your token is displayed instantly and saved to your receipt'].map((step, index) => (
            <li key={step} className="flex gap-2.5">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[10px] font-bold text-brand-700 shadow-sm">{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-white p-3 text-[11px] text-ink-500">
          <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          Tokens are issued by the disco. If delivery fails, your wallet is refunded automatically.
        </div>
      </div>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Confirm electricity payment"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={loading}>Cancel</Button>
            <Button onClick={pay} loading={loading}>Pay {formatNairaClient(amountKobo)}</Button>
          </>
        }
      >
        {verification ? (
          <div>
            <ConfirmLine label="Provider" value={biller?.name ?? billerCode} />
            <ConfirmLine label="Customer" value={verification.customerName} />
            <ConfirmLine label="Meter" value={`${meter} (${meterType.toLowerCase()})`} />
            <ConfirmLine label="Amount" value={formatNairaClient(amountKobo)} />
            <BalanceAfter balance={balance} amount={amountKobo} />
            {hasTransactionPin ? (
              <Field label="Transaction PIN" htmlFor="electricity-pin" className="mt-3">
                <Input
                  id="electricity-pin"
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
    </div>
  );
}
