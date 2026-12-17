import { cn } from '@/lib/cn';

export function MiniBarChart({
  data,
  className,
  formatValue,
}: {
  data: Array<{ date: string; volume: number; count: number }>;
  className?: string;
  formatValue?: (value: number) => string;
}) {
  const max = Math.max(...data.map((d) => d.volume), 1);
  return (
    <div className={cn('flex h-32 items-end gap-1.5', className)}>
      {data.map((point) => {
        const height = Math.max(4, Math.round((point.volume / max) * 100));
        const label = new Date(`${point.date}T12:00:00Z`).toLocaleDateString('en-NG', {
          weekday: 'short',
          timeZone: 'Africa/Lagos',
        });
        return (
          <div key={point.date} className="group relative flex flex-1 flex-col items-center gap-1.5">
            <div className="relative flex h-24 w-full items-end">
              <div
                className="w-full rounded-md bg-brand/15 transition-all duration-500 group-hover:bg-brand/35"
                style={{ height: `${height}%` }}
              />
            </div>
            <span className="text-[9px] font-medium text-ink-400">{label}</span>
            <div className="pointer-events-none absolute -top-8 z-10 hidden whitespace-nowrap rounded-md bg-ink-900 px-2 py-1 text-[9.5px] text-white group-hover:block">
              {formatValue ? formatValue(point.volume) : point.count}
            </div>
          </div>
        );
      })}
    </div>
  );
}
