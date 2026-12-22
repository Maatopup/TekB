import { ScrollText } from 'lucide-react';
import { getAuth } from '@/lib/auth';
import { recentAudit } from '@/lib/audit';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audit log' };

export default async function AdminAuditPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const logs = await recentAudit(auth.tenant.id, 100);

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Immutable record of every sensitive action — who did what, when and from where."
      />

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
          <p className="text-[12.5px] font-bold text-ink-900">Recent activity</p>
          <span className="badge badge-neutral">{logs.length} entries</span>
        </div>
        {logs.length === 0 ? (
          <div className="p-10 text-center">
            <ScrollText className="mx-auto h-8 w-8 text-ink-300" />
            <p className="mt-2 text-[12px] text-ink-500">No audit entries yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Action</th><th>Actor</th><th>Entity</th><th>Meta</th><th>IP</th><th>Time</th></tr></thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="font-mono text-[10.5px] font-semibold text-ink-900">{log.action}</td>
                    <td className="text-[11px]">{log.actorId ? <span className="font-mono text-[9.5px] text-ink-500">{log.actorId.slice(0, 10)}</span> : 'system'}</td>
                    <td className="text-[10.5px] text-ink-500">{log.entity ?? '—'}{log.entityId ? <p className="font-mono text-[9px] text-ink-400">{log.entityId.slice(0, 10)}</p> : null}</td>
                    <td className="max-w-[260px]"><p className="truncate text-[9.5px] text-ink-500">{log.metaJson ? JSON.stringify(log.metaJson) : '—'}</p></td>
                    <td className="font-mono text-[9.5px] text-ink-400">{log.ip ?? '—'}</td>
                    <td className="whitespace-nowrap text-[10px] text-ink-500">{formatDateTime(log.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
