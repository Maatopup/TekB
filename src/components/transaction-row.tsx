import Link from 'next/link';
import { ChevronRight, GraduationCap, KeyRound, Phone, Tv, Wifi, Zap } from 'lucide-react';
import { formatNaira } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { TRANSACTION_STATUS_META, type TransactionStatus } from '@/lib/constants';
import { cn } from '@/lib/cn';

const icons: Record<string, React.ReactNode> = {
  DATA: <Wifi className="h-4 w-4" />,
  AIRTIME: <Phone className="h-4 w-4" />,
  ELECTRICITY: <Zap className="h-4 w-4" />,
  CABLE: <Tv className="h-4 w-4" />,
  RECHARGE_PIN: <KeyRound className="h-4 w-4" />,
  EXAM_PIN: <GraduationCap className="h-4 w-4" />,
};

export interface TransactionLike {
  reference: string;
  service: string;
  status: string;
  amount: number;
  recipient: string;
  recipientName?: string | null;
  planName?: string | null;
  createdAt: Date | string;
}

export function TransactionRow({ transaction }: { transaction: TransactionLike }) {
  const status = (TRANSACTION_STATUS_META[transaction.status as TransactionStatus] ?? TRANSACTION_STATUS_META.PENDING);
  return (
    <Link
      href={`/dashboard/transactions/${encodeURIComponent(transaction.reference)}`}
      className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-ink-50/70"
    >
      <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl', {
        'bg-amber-50 text-amber-600': transaction.service === 'AIRTIME',
        'bg-sky-50 text-sky-600': transaction.service === 'DATA',
        'bg-violet-50 text-violet-600': transaction.service === 'ELECTRICITY',
        'bg-rose-50 text-rose-600': transaction.service === 'CABLE',
        'bg-emerald-50 text-emerald-600': transaction.service === 'RECHARGE_PIN' || transaction.service === 'EXAM_PIN',
      })}>
        {icons[transaction.service] ?? <Wifi className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-ink-900">
          {transaction.planName ?? transaction.service.replace('_', ' ')}
        </p>
        <p className="truncate text-[11px] text-ink-500">
          {transaction.recipientName ?? transaction.recipient} · {formatDateTime(transaction.createdAt)}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[13px] font-bold text-ink-900">{formatNaira(transaction.amount)}</p>
        <span className={cn(status.className, 'mt-1 !px-1.5 !py-0.5 !text-[9px]')}>{status.label}</span>
      </div>
      <ChevronRight className="hidden h-3.5 w-3.5 text-ink-300 sm:block" />
    </Link>
  );
}
