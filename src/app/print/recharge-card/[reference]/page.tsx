import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { getTransactionDetail } from '@/lib/services/purchase';
import { ApiError } from '@/lib/api';
import { formatNaira } from '@/lib/money';
import { formatDateShort } from '@/lib/format';
import { NETWORK_META, type Network } from '@/lib/constants';
import { PrintButton } from '@/components/print-button';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Recharge card' };

function groupPin(pin: string): string {
  return pin.replace(/[^A-Za-z0-9]/g, '').replace(/(.{4})/g, '$1 ').trim();
}

export default async function RechargeCardPrintPage({ params }: { params: Promise<{ reference: string }> }) {
  const auth = await getAuth();
  if (!auth) redirect('/login');
  const { reference } = await params;
  const decoded = decodeURIComponent(reference);

  let tx;
  try {
    tx = await getTransactionDetail(auth.tenant.id, auth.user.id, decoded);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  if (tx.service !== 'RECHARGE_PIN' || !tx.pin) notFound();

  const meta = (tx.metaJson ?? {}) as { businessName?: string; faceValue?: number; productName?: string };
  const businessName =
    meta.businessName?.trim() || `${auth.user.firstName} ${auth.user.lastName}`.trim() || auth.tenant.name;
  const faceValue = Number(meta.faceValue ?? tx.amount);
  const network = (tx.network ?? 'MTN') as Network;
  const networkColor = NETWORK_META[network]?.color ?? auth.tenant.primaryColor;
  const brand = auth.tenant.primaryColor;

  return (
    <main className="min-h-screen bg-ink-100 px-4 py-8 print:bg-white print:p-0">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          html, body { background: #fff !important; }
          .no-print { display: none !important; }
          .recharge-card { box-shadow: none !important; break-inside: avoid; }
          .recharge-card, .recharge-card * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        }
      `}</style>

      <div className="mx-auto w-full max-w-[440px]">
        <div className="no-print mb-5 flex items-center justify-between gap-3">
          <Link href={`/dashboard/transactions/${encodeURIComponent(tx.reference)}`} className="btn-outline btn-sm">
            <ArrowLeft className="h-3.5 w-3.5" /> Receipt
          </Link>
          <PrintButton label="Print card" />
        </div>

        <div className="recharge-card relative overflow-hidden rounded-[28px] border border-ink-200 bg-white shadow-lift">
          <div className="h-2.5 w-full" style={{ background: brand }} />
          <div className="pointer-events-none absolute -right-12 -top-14 h-36 w-36 rounded-full opacity-10" style={{ background: brand }} />
          <div className="pointer-events-none absolute -bottom-16 -left-12 h-40 w-40 rounded-full opacity-10" style={{ background: networkColor }} />

          <div className="relative p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[8.5px] font-bold uppercase tracking-[0.2em] text-ink-400">Recharge card</p>
                <p className="mt-1 truncate font-display text-[20px] font-extrabold tracking-tight text-ink-950">{businessName}</p>
              </div>
              <span
                className="shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm"
                style={{ background: networkColor }}
              >
                {NETWORK_META[network]?.label ?? network}
              </span>
            </div>

            <div className="mt-5 flex items-end justify-between gap-3">
              <div>
                <p className="text-[8.5px] font-bold uppercase tracking-[0.18em] text-ink-400">Value</p>
                <p className="mt-0.5 font-display text-[34px] font-extrabold leading-none tracking-tight text-ink-950">
                  {formatNaira(faceValue)}
                </p>
              </div>
              <p className="max-w-[45%] pb-1 text-right text-[9.5px] leading-snug text-ink-500">
                {tx.planName ?? meta.productName ?? 'Recharge PIN'}
              </p>
            </div>

            <div className="mt-5 rounded-2xl border border-dashed border-ink-300 bg-ink-50/80 px-4 py-4 text-center">
              <p className="text-[8px] font-bold uppercase tracking-[0.24em] text-ink-500">Scratch / dial PIN</p>
              <p className="mt-1.5 break-all font-mono text-[22px] font-extrabold tracking-[0.14em] text-ink-950">
                {groupPin(tx.pin.pin)}
              </p>
              <p className="mt-1.5 text-[8.5px] leading-snug text-ink-500">
                Use this PIN on the {NETWORK_META[network]?.label ?? network} recharge menu or USSD.
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-1 text-[8px] font-medium uppercase tracking-wide text-ink-400">
              <span>Serial {tx.pin.serial}</span>
              <span>Ref {tx.reference}</span>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-ink-100 pt-3 text-[8.5px] text-ink-400">
              <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3 w-3" /> Powered by {auth.tenant.name}</span>
              <span>{formatDateShort(tx.createdAt)}</span>
            </div>
          </div>
        </div>

        <p className="no-print mt-4 text-center text-[10.5px] leading-relaxed text-ink-400">
          For best results, print at 100% scale on A4. The card background may need “Background graphics” enabled.
        </p>
      </div>
    </main>
  );
}
