'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, MapPin, ShoppingBag, Sparkles, Tag } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BalanceAfter, ConfirmLine, PurchaseResultModal, type PurchaseResultData } from '@/components/purchase/purchase-result';
import { NIGERIAN_STATES } from '@/lib/constants';

export interface StoreVariation {
  name: string;
  options: string[];
}

export interface StoreItem {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: string;
  price: number;
  compareAtPrice: number | null;
  badge: string | null;
  imageUrl: string | null;
  planCode: string | null;
  requiresShipping: boolean;
  variations: StoreVariation[];
}

export interface DeliveryAddress {
  name: string;
  phone: string;
  street: string;
  city: string;
  state: string;
}

const PHONE_PATTERN = /^0[789][01]\d{8}$/;

export function StoreGrid({
  items,
  balance,
  defaultPhone,
  defaultAddress,
  hasTransactionPin,
}: {
  items: StoreItem[];
  balance: number;
  defaultPhone: string;
  defaultAddress: DeliveryAddress;
  hasTransactionPin: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [selected, setSelected] = useState<StoreItem | null>(null);
  const [phone, setPhone] = useState(defaultPhone);
  const [shipping, setShipping] = useState<DeliveryAddress>({
    ...defaultAddress,
    phone: defaultAddress.phone || defaultPhone,
  });
  const [variation, setVariation] = useState<Record<string, string>>({});
  const [saveAddress, setSaveAddress] = useState(true);
  const [transactionPin, setTransactionPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PurchaseResultData | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  function openOrder(item: StoreItem) {
    setSelected(item);
    setError(null);
    setVariation(
      Object.fromEntries(
        item.variations
          .filter((group) => group.options.length > 0)
          .map((group) => [group.name, group.options[0]]),
      ),
    );
  }

  async function buy() {
    if (!selected) return;
    const variationPayload = Object.keys(variation).length > 0 ? variation : undefined;

    if (selected.requiresShipping) {
      if (shipping.name.trim().length < 2) {
        setError('Enter the recipient name');
        return;
      }
      if (!PHONE_PATTERN.test(shipping.phone.trim())) {
        setError('Enter a valid 11-digit delivery phone number');
        return;
      }
      if (shipping.street.trim().length < 5) {
        setError('Enter the full street address');
        return;
      }
      if (shipping.city.trim().length < 2) {
        setError('Enter the city or town');
        return;
      }
      if (!NIGERIAN_STATES.includes(shipping.state as (typeof NIGERIAN_STATES)[number])) {
        setError('Select a delivery state');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const data = await api<{
          order: { id: string; reference: string; status: string; amount: number };
        }>('/api/store/orders', {
          method: 'POST',
          json: {
            itemId: selected.id,
            shipping: {
              name: shipping.name.trim(),
              phone: shipping.phone.trim(),
              street: shipping.street.trim(),
              city: shipping.city.trim(),
              state: shipping.state,
            },
            variation: variationPayload,
            saveAddress,
            transactionPin: transactionPin || undefined,
            idempotencyKey,
          },
        });
        setSelected(null);
        setResult({
          transactionId: data.order.id,
          reference: data.order.reference,
          status: data.order.status,
          amountKobo: data.order.amount,
          service: 'STORE',
          message: 'Your order has been received. The store team will contact you about delivery.',
        });
        setIdempotencyKey(crypto.randomUUID());
        router.refresh();
        toast({ title: 'Order placed', description: 'Delivery details saved.', tone: 'success' });
      } catch (err) {
        const message = err instanceof ApiClientError ? err.message : 'Could not complete the order';
        setError(message);
        toast({ title: 'Order failed', description: message, tone: 'error' });
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!PHONE_PATTERN.test(phone.trim())) {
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
          storefrontVariation: variationPayload,
          transactionPin: transactionPin || undefined,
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
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {items.map((item) => {
          const discount = item.compareAtPrice && item.compareAtPrice > item.price
            ? Math.round((1 - item.price / item.compareAtPrice) * 100)
            : 0;
          const canBuy = Boolean(item.planCode) || item.requiresShipping;
          return (
            <div key={item.id} className="card group flex min-w-0 flex-col overflow-hidden">
              <div className="relative flex h-24 items-center justify-center overflow-hidden bg-gradient-to-br from-brand-50 via-white to-accent/10 sm:h-32">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ShoppingBag className="h-9 w-9 text-brand-400 sm:h-10 sm:w-10" />
                )}
                {item.badge ? <span className="absolute left-2 top-2 badge badge-brand !text-[9px] sm:left-3 sm:top-3">{item.badge}</span> : null}
                {discount > 0 ? <span className="absolute right-2 top-2 badge badge-success !text-[9px] sm:right-3 sm:top-3">-{discount}%</span> : null}
              </div>
              <div className="flex flex-1 flex-col p-3 sm:p-4">
                <p className="truncate text-[9px] font-semibold uppercase tracking-wider text-ink-400 sm:text-[10px]">{item.category.toLowerCase()}</p>
                <p className="mt-1 line-clamp-2 font-display text-[13px] font-bold leading-snug text-ink-900 sm:text-[15px]">{item.title}</p>
                {item.description ? <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-ink-500 sm:text-[11.5px]">{item.description}</p> : null}
                <div className="mt-auto pt-3">
                  <div>
                    <p className="font-display text-[15px] font-extrabold text-brand-700 sm:text-[18px]">{formatNairaClient(item.price)}</p>
                    {item.compareAtPrice ? (
                      <p className="text-[10px] text-ink-400 line-through sm:text-[10.5px]">{formatNairaClient(item.compareAtPrice)}</p>
                    ) : null}
                  </div>
                  {item.category === 'CABLE' ? (
                    <Link href="/dashboard/cable" className="btn-outline btn-sm mt-2 w-full justify-center">
                      Renew <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : canBuy ? (
                    <Button size="sm" className="mt-2 w-full justify-center" onClick={() => openOrder(item)}>
                      {item.requiresShipping ? 'Order' : 'Buy now'}
                    </Button>
                  ) : (
                    <p className="mt-2 text-center text-[10.5px] font-medium text-ink-400">Unavailable</p>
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
        description={
          selected?.requiresShipping
            ? 'Add the delivery address and phone number for this product.'
            : 'Tell us where to deliver this bundle.'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)} disabled={loading}>Cancel</Button>
            <Button onClick={buy} loading={loading}>{selected ? `Pay ${formatNairaClient(selected.price)}` : 'Pay'}</Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl bg-brand-50 p-3">
              {selected.imageUrl ? (
                <img
                  src={selected.imageUrl}
                  alt={selected.title}
                  className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-brand-100"
                />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-brand-700" />
              )}
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-bold text-ink-900">{selected.title}</p>
                <p className="line-clamp-2 text-[10.5px] text-ink-500">{selected.description}</p>
              </div>
            </div>

            {selected.variations.map((group) => (
              <Field key={group.name} label={group.name} htmlFor={`var-${group.name}`}>
                <Select
                  id={`var-${group.name}`}
                  value={variation[group.name] ?? ''}
                  onChange={(event) => setVariation({ ...variation, [group.name]: event.target.value })}
                >
                  {group.options.map((option) => <option key={option} value={option}>{option}</option>)}
                </Select>
              </Field>
            ))}

            {selected.requiresShipping ? (
              <div className="space-y-3 rounded-xl border border-ink-200 bg-ink-50/60 p-3">
                <p className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-ink-800">
                  <MapPin className="h-3.5 w-3.5 text-brand-700" /> Shipping address
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Recipient name" htmlFor="store-ship-name">
                    <Input id="store-ship-name" value={shipping.name} onChange={(event) => setShipping({ ...shipping, name: event.target.value })} placeholder="Full name" />
                  </Field>
                  <Field label="Phone number" htmlFor="store-ship-phone">
                    <Input id="store-ship-phone" type="tel" inputMode="tel" value={shipping.phone} onChange={(event) => setShipping({ ...shipping, phone: event.target.value })} placeholder="08031234567" />
                  </Field>
                  <Field label="Street address" htmlFor="store-ship-street" className="sm:col-span-2">
                    <Textarea id="store-ship-street" rows={2} value={shipping.street} onChange={(event) => setShipping({ ...shipping, street: event.target.value })} placeholder="House number, street, area, landmark" />
                  </Field>
                  <Field label="City / town" htmlFor="store-ship-city">
                    <Input id="store-ship-city" value={shipping.city} onChange={(event) => setShipping({ ...shipping, city: event.target.value })} placeholder="Kano" />
                  </Field>
                  <Field label="State" htmlFor="store-ship-state">
                    <Select id="store-ship-state" value={shipping.state} onChange={(event) => setShipping({ ...shipping, state: event.target.value })}>
                      <option value="">Select state</option>
                      {NIGERIAN_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                    </Select>
                  </Field>
                </div>
                <label className="flex items-start gap-2 text-[11px] text-ink-600">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-3.5 w-3.5 rounded border-ink-300"
                    checked={saveAddress}
                    onChange={(event) => setSaveAddress(event.target.checked)}
                  />
                  Save this as my default delivery address
                </label>
              </div>
            ) : (
              <Field label="Recipient phone number" htmlFor="store-phone" error={error ?? undefined}>
                <Input id="store-phone" type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
              </Field>
            )}

            {hasTransactionPin ? (
              <Field label="Transaction PIN" htmlFor="store-pin" hint="Required to authorise the wallet debit.">
                <Input
                  id="store-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="off"
                  value={transactionPin}
                  onChange={(event) => setTransactionPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </Field>
            ) : null}

            {selected.requiresShipping && error ? (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700">{error}</p>
            ) : null}

            <div>
              <ConfirmLine label="Deal price" value={formatNairaClient(selected.price)} />
              {selected.compareAtPrice ? <ConfirmLine label="Normal price" value={<span className="line-through text-ink-400">{formatNairaClient(selected.compareAtPrice)}</span>} /> : null}
              <BalanceAfter balance={balance} amount={selected.price} />
            </div>
            <p className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-400"><Tag className="h-3 w-3" /> Deals are limited and may end without notice.</p>
          </div>
        ) : null}
      </Modal>

      <PurchaseResultModal result={result} onClose={() => setResult(null)} />
    </div>
  );
}
