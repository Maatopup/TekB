import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, ListChecks, Smartphone } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { getTransactionDetail } from '@/lib/services/purchase';
import { ApiError } from '@/lib/api';
import { PrintButton } from '@/components/print-button';
import { RechargeCard } from '@/components/recharge-card';
import { deriveFaceValueKobo } from '@/lib/pin-format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Recharge card' };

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
  const network = tx.network ?? 'MTN';
  const productName = tx.planName ?? meta.productName ?? 'Recharge PIN';
  const storedFaceValue = Number(meta.faceValue);
  const faceValue =
    Number.isFinite(storedFaceValue) && storedFaceValue > 0
      ? storedFaceValue
      : deriveFaceValueKobo(productName, tx.amount);

  return (
    <main className="min-h-screen bg-ink-100 px-4 py-8 print:min-h-0 print:bg-white print:p-0">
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
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-2">
          <Link href={`/dashboard/transactions/${encodeURIComponent(tx.reference)}`} className="btn-outline btn-sm">
            <ArrowLeft className="h-3.5 w-3.5" /> Receipt
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/dashboard/pins/cards" className="btn-outline btn-sm">
              <ListChecks className="h-3.5 w-3.5" /> All PIN cards
            </Link>
            <Link
              href={`/print/recharge-cards?${new URLSearchParams({ refs: tx.reference, mode: 'mini' }).toString()}`}
              className="btn-outline btn-sm"
            >
              <Smartphone className="h-3.5 w-3.5" /> Mini printer
            </Link>
            <PrintButton label="Print card" />
          </div>
        </div>

        <RechargeCard
          card={{
            businessName,
            network,
            faceValue,
            productName,
            pin: tx.pin.pin,
            serial: tx.pin.serial,
            reference: tx.reference,
            createdAt: tx.createdAt,
            tenantName: auth.tenant.name,
            brandColor: auth.tenant.primaryColor,
          }}
        />

        <p className="no-print mt-4 text-center text-[10.5px] leading-relaxed text-ink-400">
          For best results, print at 100% scale on A4. The card background may need “Background graphics” enabled.
        </p>
      </div>
    </main>
  );
}
