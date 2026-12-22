'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, KeyRound, Layers, Printer, Smartphone } from 'lucide-react';
import { formatNairaClient } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui';

export interface PinCardSummary {
  reference: string;
  network: string;
  faceValue: number;
  productName: string;
  businessName: string | null;
  serial: string;
  createdAt: string;
}

export function PinCardMerge({ cards, fallbackName }: { cards: PinCardSummary[]; fallbackName: string }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(cards.map((card) => card.reference)));

  const selectedCards = useMemo(
    () => cards.filter((card) => selected.has(card.reference)),
    [cards, selected],
  );
  const allSelected = selected.size === cards.length && cards.length > 0;

  function toggle(reference: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(reference)) next.delete(reference);
      else next.add(reference);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(cards.map((card) => card.reference)));
  }

  function print(mode: 'standard' | 'mini') {
    if (selectedCards.length === 0) return;
    const refs = selectedCards.map((card) => card.reference).join(',');
    router.push(`/print/recharge-cards?${new URLSearchParams({ refs, mode }).toString()}`);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white px-4 py-3">
        <div>
          <p className="text-[12.5px] font-bold text-ink-900">{selected.size} of {cards.length} selected</p>
          <p className="mt-0.5 text-[10.5px] text-ink-500">Merge the selected PINs into one print job.</p>
        </div>
        <button type="button" onClick={toggleAll} className="text-[11px] font-bold text-brand-700 hover:underline">
          {allSelected ? 'Clear all' : 'Select all'}
        </button>
      </div>

      <div className="mt-3 space-y-2">
        {cards.map((card) => {
          const active = selected.has(card.reference);
          return (
            <button
              key={card.reference}
              type="button"
              onClick={() => toggle(card.reference)}
              aria-pressed={active}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition',
                active ? 'border-brand-300 bg-brand-50/50' : 'border-ink-200 bg-white hover:border-ink-300',
              )}
            >
              <span
                className={cn(
                  'grid h-5 w-5 shrink-0 place-items-center rounded-md border transition',
                  active ? 'border-brand-600 bg-brand text-white' : 'border-ink-300 bg-white text-transparent',
                )}
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <KeyRound className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-bold text-ink-950">
                  {card.businessName ?? fallbackName}
                </span>
                <span className="block truncate text-[10.5px] text-ink-500">
                  {card.network} · {card.productName}
                </span>
                <span className="block truncate text-[9.5px] text-ink-400">
                  {card.serial} · {formatDateTime(card.createdAt)}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[12.5px] font-extrabold text-ink-900">{formatNairaClient(card.faceValue)}</span>
                <span className="block font-mono text-[8.5px] text-ink-400">{card.reference}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button onClick={() => print('standard')} disabled={selected.size === 0} className="w-full">
          <Layers className="h-4 w-4" /> Print merged cards
        </Button>
        <Button variant="outline" onClick={() => print('mini')} disabled={selected.size === 0} className="w-full">
          <Smartphone className="h-4 w-4" /> Mini printer (58mm)
        </Button>
      </div>

      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[10.5px] text-ink-400">
        <Printer className="h-3.5 w-3.5" /> Both options open a print-ready page. Choose the destination printer there.
      </p>
    </div>
  );
}
