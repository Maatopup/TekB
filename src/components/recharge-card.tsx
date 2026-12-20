import { ShieldCheck } from 'lucide-react';
import { formatNaira } from '@/lib/money';
import { formatDateShort } from '@/lib/format';
import { NETWORK_META, type Network } from '@/lib/constants';
import { groupPin } from '@/lib/pin-format';

export interface RechargeCardViewData {
  businessName: string;
  network: string;
  faceValue: number;
  productName: string;
  pin: string;
  serial: string;
  reference: string;
  createdAt: Date | string;
  tenantName: string;
  brandColor: string;
}

function networkColor(network: string, fallback: string): string {
  return NETWORK_META[network as Network]?.color ?? fallback;
}

/** Full-size, brand-coloured card used for standard A4 printing. */
export function RechargeCard({ card }: { card: RechargeCardViewData }) {
  const network = card.network as Network;
  return (
    <article className="recharge-card relative overflow-hidden rounded-[28px] border border-ink-200 bg-white shadow-lift">
      <div className="h-2.5 w-full" style={{ background: card.brandColor }} />
      <div
        className="pointer-events-none absolute -right-12 -top-14 h-36 w-36 rounded-full opacity-10"
        style={{ background: card.brandColor }}
      />
      <div
        className="pointer-events-none absolute -bottom-16 -left-12 h-40 w-40 rounded-full opacity-10"
        style={{ background: networkColor(card.network, card.brandColor) }}
      />

      <div className="relative p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[8.5px] font-bold uppercase tracking-[0.2em] text-ink-400">Recharge card</p>
            <p className="mt-1 truncate font-display text-[20px] font-extrabold tracking-tight text-ink-950">{card.businessName}</p>
          </div>
          <span
            className="shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm"
            style={{ background: networkColor(card.network, card.brandColor) }}
          >
            {NETWORK_META[network]?.label ?? card.network}
          </span>
        </div>

        <div className="mt-5 flex items-end justify-between gap-3">
          <div>
            <p className="text-[8.5px] font-bold uppercase tracking-[0.18em] text-ink-400">Value</p>
            <p className="mt-0.5 font-display text-[34px] font-extrabold leading-none tracking-tight text-ink-950">
              {formatNaira(card.faceValue)}
            </p>
          </div>
          <p className="max-w-[45%] pb-1 text-right text-[9.5px] leading-snug text-ink-500">{card.productName}</p>
        </div>

        <div className="mt-5 rounded-2xl border border-dashed border-ink-300 bg-ink-50/80 px-4 py-4 text-center">
          <p className="text-[8px] font-bold uppercase tracking-[0.24em] text-ink-500">Scratch / dial PIN</p>
          <p className="mt-1.5 break-all font-mono text-[22px] font-extrabold tracking-[0.14em] text-ink-950">
            {groupPin(card.pin)}
          </p>
          <p className="mt-1.5 text-[8.5px] leading-snug text-ink-500">
            Use this PIN on the {NETWORK_META[network]?.label ?? card.network} recharge menu or USSD.
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-1 text-[8px] font-medium uppercase tracking-wide text-ink-400">
          <span>Serial {card.serial}</span>
          <span>Ref {card.reference}</span>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-ink-100 pt-3 text-[8.5px] text-ink-400">
          <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3 w-3" /> Powered by {card.tenantName}</span>
          <span>{formatDateShort(card.createdAt)}</span>
        </div>

        <p className="mt-3 rounded-lg bg-ink-50 px-2.5 py-1.5 text-center text-[7.5px] font-semibold leading-snug text-ink-500">
          PINs cannot be re-issued once revealed. Keep this card safe.
        </p>
      </div>
    </article>
  );
}

/** Compact monochrome slip designed for 58mm Bluetooth/thermal printers. */
export function MiniRechargeSlip({ card }: { card: RechargeCardViewData }) {
  const network = card.network as Network;
  return (
    <article className="mini-slip break-inside-avoid border-b border-dashed border-black/50 py-2.5 font-mono text-black">
      <div className="flex items-baseline justify-between gap-2 border-b border-black/30 pb-1">
        <span className="truncate text-[10px] font-bold uppercase tracking-wide">{card.businessName}</span>
        <span className="shrink-0 text-[9px] font-bold">{NETWORK_META[network]?.label ?? card.network}</span>
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-2">
        <span className="text-[13px] font-bold">{formatNaira(card.faceValue)}</span>
        <span className="max-w-[55%] truncate text-right text-[7.5px]">{card.productName}</span>
      </div>
      <p className="mt-1 break-all text-[14px] font-bold tracking-[0.12em]">{groupPin(card.pin)}</p>
      <div className="mt-1 flex justify-between gap-2 text-[7.5px]">
        <span className="truncate">SN {card.serial}</span>
        <span className="shrink-0">{formatDateShort(card.createdAt)}</span>
      </div>
      <div className="mt-0.5 flex justify-between gap-2 text-[7.5px]">
        <span className="truncate">Ref {card.reference}</span>
        <span className="shrink-0 uppercase">{card.tenantName}</span>
      </div>
      <p className="mt-1 border-t border-black/30 pt-1 text-[6.5px] leading-tight">
        PINs cannot be re-issued once revealed.
      </p>
    </article>
  );
}
