'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Signal } from 'lucide-react';
import { NETWORK_META, NETWORKS, type Network } from '@/lib/constants';
import { formatNairaClient } from '@/lib/client';
import { cn } from '@/lib/cn';

export interface PublicPlan {
  code: string;
  network: string;
  name: string;
  size: string | null;
  validity: string | null;
  price: number;
}

export function PlanBoard({ plans, signedIn }: { plans: PublicPlan[]; signedIn: boolean }) {
  const available = NETWORKS.filter((network) => plans.some((plan) => plan.network === network));
  const [active, setActive] = useState<Network>(available[0] ?? 'MTN');
  const visible = plans.filter((plan) => plan.network === active).slice(0, 8);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {available.map((network) => {
          const meta = NETWORK_META[network];
          return (
            <button
              key={network}
              type="button"
              onClick={() => setActive(network)}
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12.5px] font-semibold transition',
                active === network
                  ? 'border-ink-900 bg-ink-900 text-white shadow-sm'
                  : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300',
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: meta.color }} />
              {meta.label}
            </button>
          );
        })}
        <span className="ml-auto hidden items-center gap-1.5 text-[11.5px] text-ink-400 sm:flex">
          <Signal className="h-3.5 w-3.5" /> Live prices
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {visible.map((plan) => {
          const href = signedIn
            ? `/dashboard/data?plan=${encodeURIComponent(plan.code)}`
            : `/register?next=${encodeURIComponent(`/dashboard/data?plan=${plan.code}`)}`;
          return (
            <div key={plan.code} className="group rounded-xl border border-ink-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-display text-[18px] font-bold tracking-tight text-ink-900">
                    {plan.size ?? plan.name}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-ink-500">{plan.validity ?? '30 days'}</p>
                </div>
                <span
                  className="rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
                  style={{ background: `${NETWORK_META[active].color}22`, color: '#334155' }}
                >
                  {NETWORK_META[active].label}
                </span>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <p className="font-display text-[17px] font-extrabold text-brand-700">
                  {formatNairaClient(plan.price)}
                </p>
                <Link
                  href={href}
                  className="inline-flex items-center gap-1 rounded-lg bg-ink-100 px-2.5 py-1.5 text-[11.5px] font-semibold text-ink-700 transition group-hover:bg-brand group-hover:text-white"
                >
                  Buy <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-ink-200 bg-white p-6 text-center text-[13px] text-ink-500">
          Prices are being updated. Please check back shortly.
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[12px] text-ink-500">
        <p>Prices include delivery. Failed transactions are refunded automatically.</p>
        <Link href={signedIn ? '/dashboard/data' : '/register'} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
          See all data plans <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
