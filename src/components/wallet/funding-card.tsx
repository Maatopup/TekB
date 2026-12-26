'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, Check, Copy, Landmark, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { api, ApiClientError, copyToClipboard, formatNairaClient } from '@/lib/client';
import { Button, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';

export interface ReservedAccountView {
  accountNumber: string;
  accountName: string;
  bankName: string;
  bankCode?: string;
  createdAt?: string;
}

export function FundingCard({
  balance,
  account,
  verified,
  providerReady,
  providerConfigured,
  providerStatus,
}: {
  balance: number;
  account: ReservedAccountView | null;
  verified: boolean;
  providerReady: boolean;
  providerConfigured?: boolean;
  providerStatus?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const sandboxAccount = Boolean(account && /sandbox/i.test(account.bankName));

  async function copy(value: string) {
    await copyToClipboard(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  async function create() {
    setCreating(true);
    setError(null);
    try {
      const data = await api<{ account: ReservedAccountView }>('/api/wallet/reserved-account', { method: 'POST' });
      toast({ title: 'Funding account ready', description: data.account.accountNumber, tone: 'success' });
      setConfirm(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not create your account');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="relative overflow-hidden rounded-3xl bg-ink-950 p-5 text-white sm:p-6">
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-brand/30 blur-3xl" />
      <div className="relative">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-white/45">Wallet balance</p>
            <p className="mt-2 font-display text-[34px] font-extrabold tracking-tight sm:text-[38px]">{formatNairaClient(balance)}</p>
          </div>
          <Button variant="ghost" size="sm" className="!text-white/70 hover:!bg-white/10" onClick={() => router.refresh()} icon={<RefreshCw className="h-3.5 w-3.5" />}>
            Refresh
          </Button>
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
          {account ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-white/40">Your dedicated account</p>
                  <p className="mt-1 font-display text-[26px] font-extrabold tracking-wide">{account.accountNumber}</p>
                  <p className="mt-0.5 text-[11.5px] text-white/55">{account.bankName} · {account.accountName}</p>
                  {sandboxAccount ? (
                    <span className="mt-2 inline-flex rounded-full bg-amber-400/15 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-amber-300">
                      Test account · not a real bank account
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => copy(account.accountNumber)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-[11.5px] font-semibold text-white transition hover:bg-white/20"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy number'}
                </button>
              </div>
              {sandboxAccount ? (
                <div className="mt-3 rounded-xl border border-amber-300/20 bg-amber-400/[0.07] p-3">
                  <p className="text-[10.5px] leading-relaxed text-amber-100/80">
                    This test number cannot receive real transfers. {providerReady
                      ? 'PayVessel live keys are connected — replace it with your permanent account now.'
                      : 'An administrator must connect PayVessel with live API keys before a real account can be issued.'}
                  </p>
                  {providerReady ? (
                    <Button onClick={() => setConfirm(true)} className="mt-2 !bg-white !text-ink-900 hover:!bg-white/90" size="sm">
                      Activate live account
                    </Button>
                  ) : null}
                  {providerConfigured && !providerReady ? (
                    <p className="mt-1.5 text-[10px] text-white/40">PayVessel is {providerStatus?.toLowerCase() ?? 'not active'} or missing its API key and secret.</p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-3 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-white/45">
                  <Landmark className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Transfer any amount from your bank app. Your wallet is credited automatically — no fees, no narration needed.
                </p>
              )}
            </>
          ) : verified ? (
            <div className="text-center sm:text-left">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-white/60" />
                <p className="text-[12.5px] font-semibold">Get a dedicated account number</p>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-white/50">
                We create a permanent account in your name. Every transfer to it tops up your wallet instantly.
              </p>
              {providerReady ? (
                <Button onClick={() => setConfirm(true)} className="mt-3 !bg-white !text-ink-900 hover:!bg-white/90" size="sm">
                  Generate my account
                </Button>
              ) : (
                <p className="mt-2 text-[10px] leading-relaxed text-amber-200/75">
                  Live funding accounts are unavailable until an administrator connects PayVessel. No test account will be created.
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[12.5px] font-semibold">Verify your identity to unlock funding</p>
                <p className="mt-1 text-[11px] text-white/50">KYC is required before we can issue a dedicated account number.</p>
              </div>
              <a href="/dashboard/kyc" className="rounded-lg bg-white px-3 py-2 text-[11.5px] font-semibold text-ink-900">Start KYC</a>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <a href="/dashboard/transactions" className="rounded-lg bg-white/10 px-3 py-2 text-[11.5px] font-semibold text-white hover:bg-white/15">Transactions</a>
          <a href="/dashboard/support" className="rounded-lg bg-white/10 px-3 py-2 text-[11.5px] font-semibold text-white hover:bg-white/15">Funding help</a>
        </div>
      </div>

      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={sandboxAccount ? 'Activate your live account' : 'Create your dedicated account'}
        description="This account is permanent and tied to your verified identity."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={creating}>Cancel</Button>
            <Button onClick={create} loading={creating}>{sandboxAccount ? 'Activate live account' : 'Create account'}</Button>
          </>
        }
      >
        <div className="space-y-3 text-[12.5px] text-ink-600">
          <p className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> Issued by our regulated banking partner and verified with your BVN/NIN details.</p>
          <p className="flex items-start gap-2"><Landmark className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> Transfers are credited to your wallet automatically, 24/7.</p>
          <p className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" /> You keep the same account number for life — even across new devices.</p>
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700">{error}</p> : null}
          {creating ? <p className="inline-flex items-center gap-1.5 text-[11px] text-ink-400"><Loader2 className="h-3 w-3 animate-spin" /> Talking to our banking partner…</p> : null}
        </div>
      </Modal>
    </div>
  );
}
