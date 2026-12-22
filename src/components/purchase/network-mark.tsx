import { cn } from '@/lib/cn';
import type { Network } from '@/lib/constants';

export const NETWORK_STYLE: Record<Network, { card: string; wordmark: string; badge: string }> = {
  MTN: {
    card: 'border-[#E8B800] bg-[#FFCC00] text-[#111111]',
    wordmark: 'bg-white text-[#111111]',
    badge: 'bg-[#111111] text-[#FFCC00]',
  },
  AIRTEL: {
    card: 'border-[#C90000] bg-[#E40000] text-white',
    wordmark: 'bg-white text-[#E40000]',
    badge: 'bg-white text-[#E40000]',
  },
  GLO: {
    card: 'border-[#3F9A34] bg-[#55B947] text-white',
    wordmark: 'bg-white text-[#2F7A27]',
    badge: 'bg-white text-[#2F7A27]',
  },
  '9MOBILE': {
    card: 'border-ink-200 bg-white text-[#006B53]',
    wordmark: 'bg-[#006B53] text-white',
    badge: 'bg-[#006B53] text-white',
  },
};

export function NetworkMark({ network }: { network: Network }) {
  const style = NETWORK_STYLE[network];
  if (network === 'MTN') {
    return <span className={cn('rounded-md px-1.5 py-0.5 font-display text-[13px] font-black italic tracking-tight', style.wordmark)}>MTN</span>;
  }
  if (network === 'AIRTEL') {
    return <span className={cn('rounded-md px-1.5 py-0.5 text-[13px] font-bold lowercase tracking-tight', style.wordmark)}>airtel</span>;
  }
  if (network === 'GLO') {
    return <span className={cn('rounded-md px-1.5 py-0.5 text-[14px] font-black lowercase tracking-tight', style.wordmark)}>glo</span>;
  }
  return (
    <span className="flex items-center gap-0.5 text-[13px] font-black lowercase tracking-tight">
      <span className="grid h-4 w-4 place-items-center rounded-full bg-[#006B53] text-[9px] text-white">9</span>
      mobile
    </span>
  );
}
