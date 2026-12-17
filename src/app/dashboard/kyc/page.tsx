import { BadgeCheck, CircleDashed, Clock, FileCheck2, Lock, ShieldCheck } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { getKycForUser } from '@/lib/services/kyc';
import { getReservedAccount } from '@/lib/services/payvessel';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Alert, Card } from '@/components/ui';
import { KycForm } from '@/components/kyc/kyc-form';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'KYC verification' };

export default async function KycPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const [kyc, account] = await Promise.all([
    getKycForUser(auth.tenant.id, auth.user.id),
    getReservedAccount(auth.user.id),
  ]);

  const latest = kyc.submissions[0];
  const verified = kyc.status === 'VERIFIED';
  const pending = kyc.status === 'PENDING';
  const rejected = kyc.status === 'REJECTED';
  const canSubmit = !verified && !pending;

  const steps = [
    { label: 'Submit details', done: kyc.submissions.length > 0, icon: FileCheck2 },
    { label: 'Compliance review', done: verified, icon: Clock },
    { label: 'Dedicated account', done: Boolean(account), icon: BadgeCheck },
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Identity verification"
        description="KYC keeps your wallet secure and unlocks automatic bank funding. It takes less than two minutes."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'KYC' }]}
      />

      <div className="mb-5 grid grid-cols-3 gap-2">
        {steps.map((step, index) => {
          const Icon = step.icon;
          return (
            <div key={step.label} className={cn('rounded-xl border p-3 text-center', step.done ? 'border-emerald-200 bg-emerald-50/60' : 'border-ink-200 bg-white')}>
              <span className={cn('mx-auto grid h-8 w-8 place-items-center rounded-lg', step.done ? 'bg-emerald-100 text-emerald-700' : 'bg-ink-100 text-ink-400')}>
                <Icon className="h-4 w-4" />
              </span>
              <p className="mt-2 text-[10.5px] font-semibold text-ink-700">{step.label}</p>
              <p className="text-[9px] text-ink-400">Step {index + 1}</p>
            </div>
          );
        })}
      </div>

      {verified ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck className="h-5 w-5" /></span>
            <div>
              <p className="font-display text-[17px] font-extrabold text-ink-950">You are fully verified</p>
              <p className="mt-1 text-[12px] text-ink-500">
                {latest ? `${latest.idType} ending ${latest.idNumberMasked.slice(-4)} · verified ${formatDateTime(latest.verifiedAt)}` : 'Your identity has been verified.'}
              </p>
              {account ? (
                <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[11.5px] text-emerald-800">
                  Funding account: <span className="font-mono font-bold">{account.accountNumber}</span> · {account.bankName}
                </p>
              ) : (
                <a href="/dashboard/wallet" className="btn-primary btn-sm mt-3">Generate funding account</a>
              )}
            </div>
          </div>
        </Card>
      ) : pending ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-50 text-sky-600"><CircleDashed className="h-5 w-5 animate-spin [animation-duration:3s]" /></span>
            <div>
              <p className="font-display text-[17px] font-extrabold text-ink-950">Review in progress</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-500">
                We received your {latest?.idType ?? 'identity'} submission on {formatDateTime(latest?.createdAt)}. You will be notified once approved — usually within minutes.
              </p>
              <p className="mt-3 text-[11px] text-ink-400">No action is needed. Your account keeps working in the meantime.</p>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6">
          {rejected ? (
            <Alert tone="danger" title="Previous submission rejected" className="mb-4">
              {latest?.reviewNote ?? 'The details did not match our records. Please try again with accurate information.'}
            </Alert>
          ) : (
            <Alert tone="info" title="Why we ask" className="mb-4">
              Nigerian regulations require identity checks before issuing a dedicated bank account. Your data is encrypted and only used for verification.
            </Alert>
          )}
          <KycForm defaultName={`${auth.user.firstName} ${auth.user.lastName}`} rejected={rejected} />
        </Card>
      )}

      <div className="mt-4 flex items-center justify-center gap-1.5 text-[10.5px] text-ink-400">
        <Lock className="h-3.5 w-3.5" /> Encrypted at rest · NDPR compliant · Never shared with third parties for marketing
      </div>
    </div>
  );
}
