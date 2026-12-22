'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Bell,
  Building2,
  ChevronDown,
  CreditCard,
  ExternalLink,
  Gift,
  Globe2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
  UserCog,
  UsersRound,
  Wifi,
  X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Avatar } from '@/components/ui';
import { api } from '@/lib/client';
import { LogoMark } from '@/components/logo';
import { IdleLock } from '@/components/idle-lock';
import { STAFF_PERMISSIONS, type StaffPermission } from '@/lib/permissions';

const NAV = [
  {
    label: 'Operations',
    items: [
      { href: '/admin', label: 'Overview', icon: LayoutDashboard, permission: 'overview' },
      { href: '/admin/transactions', label: 'Transactions', icon: ArrowLeftRight, permission: 'transactions' },
      { href: '/admin/users', label: 'Customers', icon: Users, permission: 'customers' },
      { href: '/admin/kyc', label: 'KYC queue', icon: ShieldCheck, permission: 'kyc' },
      { href: '/admin/funding', label: 'Funding & payments', icon: Banknote, permission: 'funding' },
    ],
  },
  {
    label: 'Commerce',
    items: [
      { href: '/admin/providers', label: 'Providers & routing', icon: Wifi, permission: 'providers' },
      { href: '/admin/catalog', label: 'Plans & billers', icon: CreditCard, permission: 'catalog' },
      { href: '/admin/pins', label: 'PIN inventory', icon: KeyRound, permission: 'pins' },
      { href: '/admin/storefront', label: 'Storefront', icon: ShoppingBag, permission: 'storefront' },
      { href: '/admin/referrals', label: 'Referrals', icon: Gift, permission: 'referrals' },
    ],
  },
  {
    label: 'Engagement',
    items: [
      { href: '/admin/whatsapp', label: 'WhatsApp bot', icon: MessageSquare, permission: 'whatsapp' },
      { href: '/admin/support', label: 'Support contacts', icon: UsersRound, permission: 'support' },
      { href: '/admin/notifications', label: 'Notifications', icon: Bell, permission: 'notifications' },
    ],
  },
  {
    label: 'Platform',
    items: [
      { href: '/admin/settings', label: 'Brand settings', icon: Settings, permission: 'settings' },
      { href: '/admin/tenants', label: 'Tenants', icon: Building2, superAdmin: true },
      { href: '/admin/staff', label: 'Staff & permissions', icon: UserCog, permission: 'staff' },
      { href: '/admin/audit', label: 'Audit log', icon: ScrollText, permission: 'audit' },
    ],
  },
];

const TITLES: Record<string, string> = {
  '/admin': 'Overview',
  '/admin/transactions': 'Transactions',
  '/admin/users': 'Customers',
  '/admin/kyc': 'KYC queue',
  '/admin/funding': 'Funding & payments',
  '/admin/providers': 'Providers & routing',
  '/admin/catalog': 'Plans & billers',
  '/admin/pins': 'PIN inventory',
  '/admin/storefront': 'Storefront',
  '/admin/referrals': 'Referrals',
  '/admin/whatsapp': 'WhatsApp bot',
  '/admin/support': 'Support contacts',
  '/admin/notifications': 'Notifications',
  '/admin/settings': 'Brand settings',
  '/admin/tenants': 'Tenants',
  '/admin/staff': 'Staff & permissions',
  '/admin/audit': 'Audit log',
};

export function AdminShell({
  children,
  user,
  tenant,
  permissions,
  hasPin = true,
}: {
  children: React.ReactNode;
  user: { firstName: string; lastName: string; email: string; role: string; avatarUrl?: string | null };
  hasPin?: boolean;
  permissions: StaffPermission[];
  tenant: {
    name: string;
    slug: string;
    isPlatform: boolean;
    apiMode: string;
    primaryColor: string;
    logoUrl?: string | null;
  };
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const title = TITLES[pathname] ?? 'Admin';
  const can = (permission: StaffPermission) => permissions.includes(permission);
  const homeHref = STAFF_PERMISSIONS.find((item) => can(item.key))?.href ?? '/dashboard';

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('tekb.preview.session');
      window.sessionStorage.removeItem('tekb.preview.session');
    }
    window.location.assign('/login');
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-[#0B1220] text-white">
      <div className="flex h-16 items-center justify-between border-b border-white/[0.08] px-4">
        <Link href={homeHref} className="flex items-center gap-2.5">
          <LogoMark name={tenant.name} logoUrl={tenant.logoUrl} className="h-8 w-8" />
          <div>
            <p className="font-display text-[13px] font-extrabold leading-tight">{tenant.name}</p>
            <p className="text-[9px] font-medium uppercase tracking-[0.14em] text-white/35">Admin console</p>
          </div>
        </Link>
        <button type="button" onClick={() => setDrawer(false)} className="grid h-7 w-7 place-items-center rounded-lg text-white/60 lg:hidden" aria-label="Close menu">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2">
        <span className="relative flex h-2 w-2">
          <span className={cn('absolute inline-flex h-full w-full rounded-full opacity-60', tenant.apiMode === 'LIVE' ? 'animate-ping bg-emerald-400' : 'bg-amber-400')} />
          <span className={cn('relative inline-flex h-2 w-2 rounded-full', tenant.apiMode === 'LIVE' ? 'bg-emerald-400' : 'bg-amber-400')} />
        </span>
        <span className="text-[10.5px] font-semibold text-white/70">{tenant.apiMode === 'LIVE' ? 'Live APIs' : 'Sandbox mode'}</span>
        <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wider text-white/50">{tenant.slug}</span>
      </div>

      <nav className="mt-2 flex-1 space-y-4 overflow-y-auto px-3 py-3 scrollbar-thin">
        {NAV.map((group) => {
          const visible = group.items.filter((item) => {
            if ('superAdmin' in item && item.superAdmin && !isSuperAdmin) return false;
            if ('permission' in item && item.permission && !can(item.permission as StaffPermission)) return false;
            return true;
          });
          if (visible.length === 0) return null;
          return (
          <div key={group.label}>
            <p className="px-3 pb-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-white/25">{group.label}</p>
            <div className="space-y-0.5">
              {visible.map((item) => {
                const active = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(`${item.href}/`));
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawer(false)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12px] font-medium transition',
                      active ? 'bg-white/[0.10] text-white' : 'text-white/55 hover:bg-white/[0.05] hover:text-white/90',
                    )}
                  >
                    <Icon className={cn('h-4 w-4', active ? 'text-brand-300' : 'text-white/35')} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
          );
        })}
      </nav>

      <div className="border-t border-white/[0.08] p-3">
        <Link href="/" target="_blank" className="flex items-center gap-2 rounded-lg px-3 py-2 text-[11.5px] font-medium text-white/55 hover:bg-white/[0.05] hover:text-white">
          <Globe2 className="h-3.5 w-3.5" /> View storefront <ExternalLink className="ml-auto h-3 w-3" />
        </Link>
        <Link href="/dashboard" className="mt-0.5 flex items-center gap-2 rounded-lg px-3 py-2 text-[11.5px] font-medium text-white/55 hover:bg-white/[0.05] hover:text-white">
          <Store className="h-3.5 w-3.5" /> Customer dashboard
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-ink-50">
      <IdleLock userName={`${user.firstName} ${user.lastName}`.trim()} hasPin={hasPin} />
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] lg:block">{sidebar}</aside>

      {drawer ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" className="absolute inset-0 bg-ink-950/60" onClick={() => setDrawer(false)} aria-label="Close menu" />
          <div className="relative h-full w-[268px] shadow-lift">{sidebar}</div>
        </div>
      ) : null}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-ink-200 bg-white/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setDrawer(true)} className="grid h-9 w-9 place-items-center rounded-xl border border-ink-200 text-ink-600 lg:hidden" aria-label="Open menu">
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-400">Admin</p>
              <p className="font-display text-[15px] font-bold leading-tight text-ink-900">{title}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {can('kyc') ? (
              <Link href="/admin/kyc" className="hidden items-center gap-1.5 rounded-lg border border-ink-200 px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 hover:bg-ink-50 sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-500" /> KYC queue
              </Link>
            ) : null}
            {can('transactions') ? (
              <Link href="/admin/transactions" className="hidden items-center gap-1.5 rounded-lg border border-ink-200 px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 hover:bg-ink-50 sm:inline-flex">
                <BarChart3 className="h-3.5 w-3.5 text-brand-600" /> Live orders
              </Link>
            ) : null}
            <div className="relative">
              <button type="button" onClick={() => setMenu((v) => !v)} className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white py-1 pl-1 pr-2 hover:bg-ink-50" aria-label="Account menu">
                <Avatar name={`${user.firstName} ${user.lastName}`} src={user.avatarUrl} className="h-7 w-7 text-[10px]" />
                <div className="hidden text-left sm:block">
                  <p className="text-[11.5px] font-semibold leading-tight text-ink-900">{user.firstName}</p>
                  <p className="text-[9px] font-medium uppercase leading-tight tracking-wider text-ink-400">{user.role.replace('_', ' ')}</p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
              </button>
              {menu ? (
                <>
                  <button type="button" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} aria-label="Close menu" />
                  <div className="absolute right-0 top-12 z-20 w-56 overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-lift animate-fade-up">
                    <div className="border-b border-ink-100 px-4 py-3">
                      <p className="truncate text-[12px] font-semibold text-ink-900">{user.firstName} {user.lastName}</p>
                      <p className="truncate text-[10.5px] text-ink-500">{user.email}</p>
                    </div>
                    <div className="p-1.5">
                      {can('settings') ? (
                        <Link href="/admin/settings" className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] text-ink-700 hover:bg-ink-50"><Settings className="h-3.5 w-3.5" /> Settings</Link>
                      ) : null}
                      <Link href="/dashboard" className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] text-ink-700 hover:bg-ink-50"><Store className="h-3.5 w-3.5" /> Customer view</Link>
                      <button type="button" onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-rose-600 hover:bg-rose-50"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] px-4 py-5 sm:px-6 sm:py-6">{children}</main>
      </div>
    </div>
  );
}
