'use client';

import { CircleCheckBig, MapPin, RefreshCw, ShieldCheck } from 'lucide-react';
import type { CustomerVerificationData } from './types';
import { Button } from '@/components/ui';

export function VerifiedCustomerCard({
  verification,
  onReset,
}: {
  verification: CustomerVerificationData;
  onReset: () => void;
}) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 animate-fade-up">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-8 w-8 place-items-center rounded-lg bg-emerald-100 text-emerald-700">
            <CircleCheckBig className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">Customer verified</p>
            <p className="mt-0.5 font-display text-[15px] font-bold text-ink-900">{verification.customerName}</p>
            <p className="text-[11.5px] text-ink-600">{verification.billerName} · {verification.accountNumber}</p>
            {verification.address ? (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink-500">
                <MapPin className="h-3 w-3" /> {verification.address}
              </p>
            ) : null}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onReset} icon={<RefreshCw className="h-3.5 w-3.5" />}>
          Change
        </Button>
      </div>
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white/70 px-2.5 py-1.5 text-[10.5px] text-emerald-800">
        <ShieldCheck className="h-3.5 w-3.5" /> Verified moments ago by the provider. Confirm the name before paying.
      </p>
    </div>
  );
}
