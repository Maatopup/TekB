'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Bell,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  CreditCard,
  GraduationCap,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  Menu,
  MessageCircle,
  Phone,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tv,
  UserRound,
  UsersRound,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { Logo, LogoMark } from '@/components/logo';
import { Avatar } from '@/components/ui';
import { NotificationBell } from './notification-bell';
import { VerifyEmailBanner } from './verify-email-banner';
import { SessionKeeper } from './session-keeper';
import { IdleLock } from '@/components/idle-lock';
import { cn } from '@/lib/cn';
import { api, formatNairaClient } from '@/lib/client';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: Home },
      { href: '/dashboard/transactions', label: 'Transactions', icon: ClipboardList },
      { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
    ],
  },
  {
    label: 'Buy services',
    items: [
      { href: '/dashboard/data', label: 'Data', icon: Wifi },
      { href: '/dashboard/airtime', label: 'Airtime', icon: Phone },
      { href: '/dashboard/electricity', label: 'Electricity', icon: Zap },
      { href: '/dashboard/cable', label: 'Cable TV', icon: Tv },
      { href: '/dashboard/pins/recharge', label: 'Recharge PINs', icon: KeyRound },
      { href: '/dashboard/pins/exam', label: 'Exam PINs', icon: GraduationCap },
      { href: '/dashboard/store', label: 'Store', icon: ShoppingBag },
    ],
  },
  {
    label: 'Account',
    items: [
      { href: '/dashboard/referrals', label: 'Referrals', icon: UsersRound },
      { href: '/dashboard/kyc', label: 'KYC verification', icon: ShieldCheck },
      { href: '/dashboard/notifications', label: 'Notifications', icon: Bell },
      { href: '/dashboard/support', label: 'Support', icon: MessageCircle },
      { href: '/dashboard/profile', label: 'Profile & security', icon: UserRound },
    ],
  },
];

const MOBILE_NAV = [
  { href: '/dashboard', label: 'Home', icon: Home },
  { href: '/dashboard/data', label: 'Data', icon: Wifi },
  { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet, primary: true },
  { href: '/dashboard/transactions', label: 'History', icon: ClipboardList },
  { href: '/dashboard/menu', label: 'More', icon: LayoutGrid },
];

const TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/dashboard/data': 'Buy data',
  '/dashboard/airtime': 'Airtime',
  '/dashboard/electricity': 'Electricity',
  '/dashboard/cable': 'Cable TV',
  '/dashboard/pins/recharge': 'Recharge PINs',
  '/dashboard/pins/exam': 'Exam PINs',
  '/dashboard/store': 'Store',
  '/dashboard/wallet': 'Wallet',
  '/dashboard/transactions': 'Transactions',
  '/dashboard/referrals': 'Referrals',
  '/dashboard/kyc': 'KYC verification',
  '/dashboard/notifications': 'Notifications',
  '/dashboard/support': 'Support',
  '/dashboard/profile': 'Profile & security',
};

export interface DashboardShellProps {
  children: React.ReactNode;
  user: {
    firstName: string;
    lastName: string;
    email: string;
    emailVerified?: boolean;
    role: string;
    kycStatus: string;
    avatarUrl?: string | null;
  };
  tenantName: string;
  tenantLogoUrl?: string | null;
  balanceKobo: number;
  unread: number;
  reservedAccountNumber?: string | null;
  hasPin?: boolean;
}

export function DashboardShell({
  children,
  user,
  tenantName,
  tenantLogoUrl,
  balanceKobo,
  unread,
  reservedAccountNumber,
  hasPin = true,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(user.role);
  const title = TITLES[pathname] ?? 'Dashboard';

  useEffect(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('tekb.preview.session');
      window.sessionStorage.removeItem('tekb.preview.session');
    }
    window.location.assign('/login');
  }

  const NavContent = (
    <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4 scrollbar-thin">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">{group.label}</p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className={cn('sidebar-link', active && 'sidebar-link-active')}>
                  <Icon className={cn('h-4 w-4', active ? 'text-brand-700' : 'text-ink-400')} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}

      {isAdmin ? (
        <Link href="/admin" className="sidebar-link border border-dashed border-ink-200 text-ink-700">
          <Settings className="h-4 w-4 text-ink-400" /> Admin dashboard
        </Link>
      ) : null}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[var(--canvas)]">
      <SessionKeeper />
      <IdleLock userName={`${user.firstName} ${user.lastName}`.trim()} hasPin={hasPin} />

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] flex-col border-r border-ink-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-ink-100 px-5">
          <Logo name={tenantName} logoUrl={tenantLogoUrl} href="/dashboard" />
        </div>

        <div className="mx-3 mt-3 rounded-2xl bg-ink-950 p-4 text-white">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">Wallet balance</p>
            <Wallet className="h-3.5 w-3.5 text-white/40" />
          </div>
          <p className="mt-1.5 font-display text-[21px] font-extrabold tracking-tight">{formatNairaClient(balanceKobo)}</p>
          <Link href="/dashboard/wallet" className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2 py-2 text-[11.5px] font-semibold text-white transition hover:bg-white/20">
            <CreditCard className="h-3.5 w-3.5" /> Fund wallet
          </Link>
        </div>

        {NavContent}

        <div className="border-t border-ink-100 p-3">
          <Link href="/dashboard/referrals" className="flex items-center gap-2.5 rounded-xl bg-gradient-to-br from-brand-50 to-accent/10 px-3 py-2.5">
            <Sparkles className="h-4 w-4 text-brand-700" />
            <div>
              <p className="text-[11.5px] font-semibold text-ink-900">Refer & earn</p>
              <p className="text-[10px] text-ink-500">Share your link, earn commission</p>
            </div>
          </Link>
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" className="absolute inset-0 bg-ink-950/50" onClick={() => setDrawerOpen(false)} aria-label="Close menu" />
          <div className="relative flex h-full w-[290px] flex-col bg-white shadow-lift animate-fade-in">
            <div className="flex h-16 items-center justify-between border-b border-ink-100 px-4">
              <Logo name={tenantName} logoUrl={tenantLogoUrl} href="/dashboard" />
              <button type="button" onClick={() => setDrawerOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-500" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-3 mt-3 rounded-2xl bg-ink-950 p-4 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">Wallet balance</p>
              <p className="mt-1 font-display text-[20px] font-extrabold">{formatNairaClient(balanceKobo)}</p>
              <Link href="/dashboard/wallet" className="mt-2.5 flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2 py-2 text-[11.5px] font-semibold">
                <CreditCard className="h-3.5 w-3.5" /> Fund wallet
              </Link>
            </div>
            {NavContent}
          </div>
        </div>
      ) : null}

      {/* Main */}
      <div className="lg:pl-[256px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-ink-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-xl border border-ink-200 bg-white text-ink-600 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="lg:hidden">
              <LogoMark name={tenantName} logoUrl={tenantLogoUrl} className="h-8 w-8" />
            </div>
            <div className="hidden lg:block">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-400">{tenantName}</p>
              <p className="font-display text-[15px] font-bold leading-tight text-ink-900">{title}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link href="/dashboard/wallet" className="btn-primary btn-sm hidden sm:inline-flex">
              <CreditCard className="h-3.5 w-3.5" /> Fund wallet
            </Link>
            <NotificationBell initialUnread={unread} />

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white py-1 pl-1 pr-2 transition hover:bg-ink-50"
                aria-label="Account menu"
              >
                <Avatar name={`${user.firstName} ${user.lastName}`} src={user.avatarUrl} className="h-7 w-7 text-[10px]" />
                <span className="hidden text-left sm:block">
                  <span className="block text-[11.5px] font-semibold leading-tight text-ink-900">{user.firstName}</span>
                  <span className="block text-[9.5px] leading-tight text-ink-400">{user.kycStatus === 'VERIFIED' ? 'Verified' : 'Unverified'}</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
              </button>

              {menuOpen ? (
                <>
                  <button type="button" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} aria-label="Close account menu" />
                  <div className="absolute right-0 top-12 z-20 w-60 overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-lift animate-fade-up">
                    <div className="border-b border-ink-100 px-4 py-3">
                      <p className="truncate text-[12.5px] font-semibold text-ink-900">{user.firstName} {user.lastName}</p>
                      <p className="truncate text-[11px] text-ink-500">{user.email}</p>
                    </div>
                    <div className="p-1.5">
                      <Link href="/dashboard/profile" className="sidebar-link py-2 text-[12.5px]"><UserRound className="h-4 w-4" /> Profile & security</Link>
                      <Link href="/dashboard/kyc" className="sidebar-link py-2 text-[12.5px]"><ShieldCheck className="h-4 w-4" /> KYC status</Link>
                      <Link href="/dashboard/support" className="sidebar-link py-2 text-[12.5px]"><CircleHelp className="h-4 w-4" /> Help & support</Link>
                      {isAdmin ? (
                        <Link href="/admin" className="sidebar-link py-2 text-[12.5px]"><Settings className="h-4 w-4" /> Admin dashboard</Link>
                      ) : null}
                      <button type="button" onClick={logout} className="sidebar-link w-full py-2 text-left text-[12.5px] text-rose-600 hover:bg-rose-50">
                        <LogOut className="h-4 w-4" /> Sign out
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1180px] px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:pb-12">
          {user.emailVerified === false ? <VerifyEmailBanner email={user.email} /> : null}
          {children}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Mobile navigation">
        <div className="grid grid-cols-5">
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
            if (item.href === '/dashboard/menu') {
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="flex flex-col items-center gap-1 py-2.5 text-ink-400"
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[9.5px] font-medium">More</span>
                </button>
              );
            }
            const content = (
              <>
                <span
                  className={cn(
                    'grid h-8 w-8 place-items-center rounded-lg transition',
                    item.primary ? 'bg-brand text-white shadow-brand' : active ? 'bg-brand-50 text-brand-700' : 'text-ink-400',
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className={cn('text-[9.5px] font-medium', active ? 'text-brand-800' : 'text-ink-400')}>{item.label}</span>
              </>
            );
            return (
              <Link key={item.href} href={item.href} className="flex flex-col items-center gap-0.5 py-2">
                {content}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
