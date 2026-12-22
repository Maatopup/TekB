'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Search, Tv } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from './purchase-result';
import { VerifiedCustomerCard } from './verify-customer';
import type { BillerOption, CustomerVerificationData } from './types';

export interface CablePlanOption {
  id: string;
  code: string;
  name: string;
  network: string;
  price: number;
  validity: string | null;
}

export function BuyCableForm({
  billers,
  plans,
  balance,
}: {
  billers: BillerOption[];
  plans: CablePlanOption[];
  balance: number;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [billerCode, setBillerCode] = useState(billers[0]?.code ?? '');
  const [smartcard, setSmartcard] = useState('');
  const [verification, setVerification] = useState<CustomerVerificationData | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CablePlanOption | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const packages = useMemo(() => plans.filter((plan) => plan.network === billerCode), [plans, billerCode]);
  const biller = billers.find((item) => item.code === billerCode);

  function reset() {
    setVerification(null);
    setVerifyError(null);
    setSelected(null);
  }

  async function verify() {
    setVerifyError(null);
    if (!/^\d{6,20}$/.test(smartcard.trim())) {
      setVerifyError('Enter a valid smartcard / IUC number');
      return;
    }
    setVerifying(true);
    try {
      const data = await api<{ verification: CustomerVerificationData }>('/api/services/verify', {
        method: 'POST',
        json: { service: 'CABLE', billerCode, recipient: smartcard.trim() },
      });
      setVerification(data.verification);
      toast({ title: 'Smartcard verified', description: data.verification.customerName, tone: 'success' });
    } catch (err) {
      setVerifyError(err instanceof ApiClientError ? err.message : 'Verification failed');
    } finally {
      setVerifying(false);
    }
  }

  async function pay() {
    if (!verification || !selected) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ result: PurchaseResultData }>('/api/transactions', {
        method: 'POST',
        json: {
          service: 'CABLE',
          billerCode,
          planCode: selected.code,
          recipient: smartcard.trim(),
          verificationToken: verification.verificationToken,
          recipientName: verification.customerName,
          idempotencyKey,
          channel: 'WEB',
        },
      });
      setConfirming(false);
      setResult(data.result);
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
      if (data.result.status === 'SUCCESS') toast({ title: 'Subscription activated', tone: 'success' });
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not complete the payment';
      setError(message);
      toast({ title: 'Payment failed', description: message, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Provider" htmlFor="cable-biller">
          <Select
            id="cable-biller"
            value={billerCode}
            onChange={(event) => {
              setBillerCode(event.target.value);
              reset();
            }}
          >
            {billers.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
          </Select>
        </Field>
        <Field label="Smartcard / IUC number" htmlFor="smartcard" error={verifyError ?? undefined}>
          <Input
            id="smartcard"
            inputMode="numeric"
            placeholder="e.g. 7032100392"
            value={smartcard}
            onChange={(event) => {
              setSmartcard(event.target.value.replace(/[^0-9]/g, ''));
              reset();
            }}
          />
        </Field>
        <Button variant="dark" onClick={verify} loading={verifying} icon={!verifying ? <Search className="h-4 w-4" /> : undefined} className="sm:mb-0">
          Verify
        </Button>
      </div>

      {verification ? (
        <div className="mt-4">
          <VerifiedCustomerCard verification={verification} onReset={reset} />
        </div>
      ) : null}

      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[13px] font-bold text-ink-900">Choose a package</p>
          <span className="text-[11px] text-ink-400">{packages.length} packages</span>
        </div>
        {packages.length === 0 ? (
          <p className="rounded-xl border border-dashed border-ink-200 p-6 text-center text-[12.5px] text-ink-500">
            No packages configured for this provider yet.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {packages.map((plan) => {
              const active = selected?.code === plan.code;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelected(plan)}
                  className={cn(
                    'relative rounded-xl border p-4 text-left transition',
                    active ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/15' : 'border-ink-200 bg-white hover:border-brand-300',
                  )}
                >
                  {active ? (
                    <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-brand text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  ) : null}
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-rose-50 text-rose-600"><Tv className="h-4 w-4" /></span>
                  <p className="mt-2 text-[13px] font-semibold text-ink-900">{plan.name}</p>
                  <p className="text-[10.5px] text-ink-500">{plan.validity ?? '1 month'}</p>
                  <p className="mt-1.5 font-display text-[15px] font-extrabold text-brand-700">{formatNairaClient(plan.price)}</p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink-50 px-4 py-3">
        <div className="text-[12px] text-ink-600">
          {selected ? (
            <>Selected: <span className="font-semibold text-ink-900">{selected.name}</span> · {formatNairaClient(selected.price)}</>
          ) : (
            'Select a package to continue'
          )}
        </div>
        <Button onClick={() => (verification ? setConfirming(true) : setVerifyError('Verify the smartcard first'))} disabled={!selected} className="btn-primary">
          Continue
        </Button>
      </div>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Confirm subscription"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={loading}>Cancel</Button>
            <Button onClick={pay} loading={loading}>{selected ? `Pay ${formatNairaClient(selected.price)}` : 'Pay'}</Button>
          </>
        }
      >
        {selected && verification ? (
          <div>
            <ConfirmLine label="Provider" value={biller?.name ?? billerCode} />
            <ConfirmLine label="Customer" value={verification.customerName} />
            <ConfirmLine label="Smartcard" value={smartcard} />
            <ConfirmLine label="Package" value={selected.name} />
            <ConfirmLine label="Amount" value={formatNairaClient(selected.price)} />
            <BalanceAfter balance={balance} amount={selected.price} />
            {error ? <p className="mt-3 text-[12px] font-medium text-rose-600">{error}</p> : null}
          </div>
        ) : null}
      </Modal>

      <PurchaseResultModal result={result} onClose={() => setResult(null)} />
    </div>
  );
}
