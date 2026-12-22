'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { GraduationCap, KeyRound, PackageOpen } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { Button, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from './purchase-result';

export interface PinProductOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
  faceValue: number;
  price: number;
  stock: number;
  source: string;
}

export function BuyPinGrid({
  products,
  balance,
  service,
}: {
  products: PinProductOption[];
  balance: number;
  service: 'RECHARGE_PIN' | 'EXAM_PIN';
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [selected, setSelected] = useState<PinProductOption | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  async function pay() {
    if (!selected) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ result: PurchaseResultData }>('/api/transactions', {
        method: 'POST',
        json: {
          service,
          pinProductId: selected.id,
          idempotencyKey,
          channel: 'WEB',
        },
      });
      setSelected(null);
      setResult(data.result);
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
      toast({ title: 'PIN purchased', description: 'Save the PIN — it cannot be re-issued.', tone: 'success' });
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not complete the purchase';
      setError(message);
      toast({ title: 'Purchase failed', description: message, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  if (products.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-ink-200 p-10 text-center">
        <PackageOpen className="mx-auto h-8 w-8 text-ink-300" />
        <p className="mt-3 text-[13px] font-semibold text-ink-700">No products available</p>
        <p className="mt-1 text-[12px] text-ink-500">New PIN products are added regularly. Check back soon.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((product) => {
          const out = product.source === 'MANUAL' && product.stock <= 0;
          return (
            <div key={product.id} className="card flex flex-col p-4">
              <div className="flex items-start justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                  {service === 'EXAM_PIN' ? <GraduationCap className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                </span>
                <span className={out ? 'badge badge-danger' : 'badge badge-success'}>
                  {out ? 'Out of stock' : product.source === 'MANUAL' ? `${product.stock} left` : 'In stock'}
                </span>
              </div>
              <p className="mt-3 font-display text-[14px] font-bold text-ink-900">{product.name}</p>
              {product.description ? <p className="mt-0.5 line-clamp-2 text-[11.5px] text-ink-500">{product.description}</p> : null}
              <div className="mt-3 flex items-end justify-between">
                <div>
                  <p className="text-[9.5px] uppercase tracking-wider text-ink-400">Price</p>
                  <p className="font-display text-[17px] font-extrabold text-brand-700">{formatNairaClient(product.price)}</p>
                </div>
                {product.faceValue > 0 && product.faceValue !== product.price ? (
                  <p className="text-[10.5px] text-ink-400">Value {formatNairaClient(product.faceValue)}</p>
                ) : null}
              </div>
              <Button
                onClick={() => {
                  setError(null);
                  setSelected(product);
                }}
                disabled={out}
                className="mt-3 w-full"
                size="sm"
                variant={out ? 'outline' : 'primary'}
              >
                {out ? 'Out of stock' : 'Buy PIN'}
              </Button>
            </div>
          );
        })}
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Confirm PIN purchase"
        description="PINs are revealed immediately after payment. Save them securely."
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)} disabled={loading}>Cancel</Button>
            <Button onClick={pay} loading={loading}>{selected ? `Pay ${formatNairaClient(selected.price)}` : 'Pay'}</Button>
          </>
        }
      >
        {selected ? (
          <div>
            <ConfirmLine label="Product" value={selected.name} />
            <ConfirmLine label="Quantity" value="1" />
            <ConfirmLine label="Price" value={formatNairaClient(selected.price)} />
            <BalanceAfter balance={balance} amount={selected.price} />
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              Treat PINs like cash. Once revealed they cannot be reversed, refunded or re-issued.
            </p>
            {error ? <p className="mt-3 text-[12px] font-medium text-rose-600">{error}</p> : null}
          </div>
        ) : null}
      </Modal>

      <PurchaseResultModal result={result} onClose={() => setResult(null)} />
    </div>
  );
}
