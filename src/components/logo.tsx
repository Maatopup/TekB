import Link from 'next/link';
import { cn } from '@/lib/cn';

export function LogoMark({
  className,
  name,
  logoUrl,
}: {
  className?: string;
  name?: string;
  logoUrl?: string | null;
}) {
  if (logoUrl) {
    return (
      <span
        className={cn(
          'relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1 ring-1 ring-ink-200/70',
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl} alt="" className="h-full w-full object-contain" />
      </span>
    );
  }

  return (
    <span
      className={cn(
        'relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand text-white shadow-brand',
        className,
      )}
      aria-hidden
    >
      <span className="absolute inset-0 bg-gradient-to-br from-white/25 to-transparent" />
      <span className="relative font-display text-[17px] font-extrabold tracking-tight">
        {(name ?? 'T').slice(0, 1).toUpperCase()}
      </span>
      <span className="absolute bottom-1 right-1 h-1 w-1 rounded-full bg-accent" />
    </span>
  );
}

export function Logo({
  name,
  logoUrl,
  href = '/',
  className,
  compact = false,
}: {
  name: string;
  logoUrl?: string | null;
  href?: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Link href={href} className={cn('flex items-center gap-2.5', className)} aria-label={`${name} home`}>
      {logoUrl ? (
        // The uploaded brand image is used on its own: most logos already
        // include the wordmark, so repeating the tenant name would duplicate it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt={name}
          className="h-9 w-auto max-w-[168px] object-contain object-left"
        />
      ) : (
        <>
          <LogoMark name={name} />
          {!compact ? (
            <span className="flex flex-col leading-none">
              <span className="font-display text-[17px] font-extrabold tracking-tight text-ink-900">{name}</span>
              <span className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-ink-400">VTU Platform</span>
            </span>
          ) : null}
        </>
      )}
    </Link>
  );
}
