'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShoppingBag, Sparkles, Tag } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { Button, Field, Input, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from '@/components/purchase/purchase-result';

export interface StoreItem {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: string;
  price: number;
  compareAtPrice: number | null;
  badge: string | null;
  planCode: string | null;
}

export function StoreGrid({
  items,
  balance,
  defaultPhone,
}: {
  items: StoreItem[];
  balance: number;
  defaultPhone: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [selected, setSelected] = useState<StoreItem | null>(null);
  const [phone, setPhone] = useState(defaultPhone);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  async function buy() {
    if (!selected) return;
    if (!/^0[789][01]\d{8}$/.test(phone.trim())) {
      setError('Enter a valid 11-digit phone number');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ result: PurchaseResultData }>('/api/transactions', {
        method: 'POST',
        json: {
          service: 'DATA',
          storefrontItemId: selected.id,
          planCode: selected.planCode,
          recipient: phone.trim(),
          idempotencyKey,
          channel: 'WEB',
        },
      });
      setSelected(null);
      setResult(data.result);
      setIdempotencyKey(crypto.randomUUID());
      router.refresh();
      toast({ title: 'Order placed', tone: 'success' });
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not complete the order';
      setError(message);
      toast({ title: 'Order failed', description: message, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  if (items.length === 0) {
    return <p className="rounded-xl border border-dashed border-ink-200 p-10 text-center text-[13px] text-ink-500">No store items yet.</p>;
  }

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const discount = item.compareAtPrice && item.compareAtPrice > item.price
            ? Math.round((1 - item.price / item.compareAtPrice) * 100)
            : 0;
          return (
            <div key={item.id} className="card group flex flex-col overflow-hidden">
              <div className="relative flex h-28 items-center justify-center overflow-hidden bg-gradient-to-br from-brand-50 via-white to-accent/10">
                <ShoppingBag className="h-10 w-10 text-brand-400" />
                {item.badge ? <span className="absolute left-3 top-3 badge badge-brand">{item.badge}</span> : null}
                {discount > 0 ? <span className="absolute right-3 top-3 badge badge-success">-{discount}%</span> : null}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">{item.category.toLowerCase()}</p>
                <p className="mt-1 font-display text-[15px] font-bold text-ink-900">{item.title}</p>
                {item.description ? <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-ink-500">{item.description}</p> : null}
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <p className="font-display text-[18px] font-extrabold text-brand-700">{formatNairaClient(item.price)}</p>
                    {item.compareAtPrice ? (
                      <p className="text-[10.5px] text-ink-400 line-through">{formatNairaClient(item.compareAtPrice)}</p>
                    ) : null}
                  </div>
                  {item.category === 'DATA' ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelected(item);
                        setError(null);
                      }}
                    >
                      Buy now
                    </Button>
                  ) : (
                    <Link href="/dashboard/cable" className="btn-outline btn-sm">
                      Renew <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Complete your order"
        description="Tell us where to deliver this bundle."
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)} disabled={loading}>Cancel</Button>
            <Button onClick={buy} loading={loading}>{selected ? `Pay ${formatNairaClient(selected.price)}` : 'Pay'}</Button>
          </>
        }
      >
        {selected ? (
          <div>
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-brand-50 p-3">
              <Sparkles className="h-4 w-4 text-brand-700" />
              <div>
                <p className="text-[12.5px] font-bold text-ink-900">{selected.title}</p>
                <p className="text-[10.5px] text-ink-500">{selected.description}</p>
              </div>
            </div>
            <Field label="Recipient phone number" htmlFor="store-phone" error={error ?? undefined}>
              <Input id="store-phone" type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </Field>
            <div className="mt-3">
              <ConfirmLine label="Deal price" value={formatNairaClient(selected.price)} />
              {selected.compareAtPrice ? <ConfirmLine label="Normal price" value={<span className="line-through text-ink-400">{formatNairaClient(selected.compareAtPrice)}</span>} /> : null}
              <BalanceAfter balance={balance} amount={selected.price} />
            </div>
            <p className="mt-3 inline-flex items-center gap-1.5 text-[10.5px] text-ink-400"><Tag className="h-3 w-3" /> Deals are limited and may end without notice.</p>
          </div>
        ) : null}
      </Modal>

      <PurchaseResultModal result={result} onClose={() => setResult(null)} />
    </div>
  );
}
