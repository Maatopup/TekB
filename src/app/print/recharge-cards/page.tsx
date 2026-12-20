import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, LayoutGrid, Printer, Smartphone } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { listPinCards } from '@/lib/services/pin-cards';
import { PrintButton } from '@/components/print-button';
import { MiniRechargeSlip, RechargeCard, type RechargeCardViewData } from '@/components/recharge-card';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Print PIN cards' };

export default async function MergedPinCardsPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ refs?: string; mode?: string }>;
}) {
  const auth = await getAuth();
  if (!auth) redirect('/login');

  const params = await searchParams;
  const references = (params.refs ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 50);
  const mode = params.mode === 'mini' ? 'mini' : 'standard';

  if (references.length === 0) redirect('/dashboard/pins/cards');

  const cards = await listPinCards({
    tenantId: auth.tenant.id,
    userId: auth.user.id,
    references,
    limit: 50,
  });

  if (cards.length === 0) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink-100 px-4">
        <div className="max-w-sm rounded-2xl border border-ink-200 bg-white p-8 text-center shadow-card">
          <p className="font-display text-[16px] font-bold text-ink-950">No printable PIN cards found</p>
          <p className="mt-1 text-[12px] text-ink-500">The selected transactions may no longer have a revealed PIN.</p>
          <Link href="/dashboard/pins/cards" className="btn-primary btn-sm mt-4">Back to PIN cards</Link>
        </div>
      </main>
    );
  }

  const fallbackName = `${auth.user.firstName} ${auth.user.lastName}`.trim() || auth.tenant.name;
  const views: RechargeCardViewData[] = cards.map((card) => ({
    businessName: card.businessName ?? fallbackName,
    network: card.network,
    faceValue: card.faceValue,
    productName: card.productName,
    pin: card.pin,
    serial: card.serial,
    reference: card.reference,
    createdAt: card.createdAt,
    tenantName: auth.tenant.name,
    brandColor: auth.tenant.primaryColor,
  }));

  const query = (nextMode: 'standard' | 'mini') =>
    `/print/recharge-cards?${new URLSearchParams({
      refs: cards.map((card) => card.reference).join(','),
      mode: nextMode,
    }).toString()}`;

  return (
    <main
      className={cn(
        'min-h-screen bg-ink-100 px-4 py-8 print:min-h-0 print:bg-white print:p-0',
        mode === 'mini' && 'px-3 py-6',
      )}
    >
      <style>{mode === 'mini' ? `
        @page { size: 58mm auto; margin: 2mm; }
        @media print {
          html, body { background: #fff !important; width: 54mm !important; margin: 0 !important; }
          .no-print { display: none !important; }
          .mini-slip { break-inside: avoid; }
        }
      ` : `
        @page { size: A4; margin: 12mm; }
        @media print {
          html, body { background: #fff !important; }
          .no-print { display: none !important; }
          .recharge-card { box-shadow: none !important; break-inside: avoid; }
          .recharge-card, .recharge-card * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        }
      `}</style>

      <div className={cn('mx-auto w-full', mode === 'mini' ? 'max-w-[230px]' : 'max-w-[460px]')}>
        <div className="no-print mb-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/dashboard/pins/cards" className="btn-outline btn-sm">
              <ArrowLeft className="h-3.5 w-3.5" /> PIN cards
            </Link>
            <PrintButton label={mode === 'mini' ? 'Print on mini printer' : 'Print merged cards'} />
          </div>
          <div className="flex rounded-xl border border-ink-200 bg-white p-1">
            <Link
              href={query('standard')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-bold transition',
                mode === 'standard' ? 'bg-ink-900 text-white' : 'text-ink-600 hover:bg-ink-50',
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> A4 cards
            </Link>
            <Link
              href={query('mini')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-bold transition',
                mode === 'mini' ? 'bg-ink-900 text-white' : 'text-ink-600 hover:bg-ink-50',
              )}
            >
              <Smartphone className="h-3.5 w-3.5" /> Mini printer
            </Link>
          </div>
          <p className="flex items-center justify-center gap-1.5 text-center text-[10.5px] text-ink-400">
            <Printer className="h-3 w-3" /> {views.length} card{views.length === 1 ? '' : 's'} merged
            {mode === 'mini' ? ' · 58mm thermal layout' : ' · A4 layout'}
          </p>
        </div>

        {mode === 'mini' ? (
          <div className="mx-auto w-full max-w-[220px] rounded-xl bg-white p-2 shadow-card print:max-w-none print:rounded-none print:p-0 print:shadow-none">
            {views.map((card) => <MiniRechargeSlip key={card.reference} card={card} />)}
          </div>
        ) : (
          <div className="grid gap-5 print:gap-4">
            {views.map((card) => <RechargeCard key={card.reference} card={card} />)}
          </div>
        )}

        <p className="no-print mt-4 text-center text-[10.5px] leading-relaxed text-ink-400">
          {mode === 'mini'
            ? 'Select your 58mm Bluetooth/thermal printer, set paper width to 58mm, and print at 100%.'
            : 'For best results, print at 100% scale on A4 with background graphics enabled.'}
        </p>
      </div>
    </main>
  );
}
