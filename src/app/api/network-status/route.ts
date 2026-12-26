import { requireUser } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';
import { getReadConnectionAsync } from '@/db';
import { NETWORKS, NETWORK_META, type Network } from '@/lib/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface StatusRow {
  network: string;
  total: number;
  successful: number;
}

/**
 * Live network health based on the last two hours of real data orders for this
 * tenant. No provider names are exposed — only an aggregate success rate.
 */
export const GET = withApi(async () => {
  const auth = await requireUser();
  const conn = await getReadConnectionAsync();
  const rows = conn
    .prepare(
      `select network,
              count(*) as total,
              sum(case when status = 'SUCCESS' then 1 else 0 end) as successful
         from transactions
        where tenant_id = ?
          and service = 'DATA'
          and network is not null
          and created_at >= ?
        group by network`,
    )
    .all(auth.tenant.id, Date.now() - 2 * 60 * 60 * 1000) as unknown as StatusRow[];

  const byNetwork = new Map(rows.map((row) => [row.network.toUpperCase(), row]));
  const maintenance = Boolean(auth.tenant.maintenanceMode);

  const networks = NETWORKS.map((network: Network) => {
    const row = byNetwork.get(network);
    const total = Number(row?.total ?? 0);
    const successful = Number(row?.successful ?? 0);
    const rate = total > 0 ? successful / total : null;
    let status: 'OPERATIONAL' | 'DEGRADED' | 'OUTAGE' = 'OPERATIONAL';
    if (maintenance) status = 'OUTAGE';
    else if (rate !== null && rate < 0.6) status = 'OUTAGE';
    else if (rate !== null && rate < 0.9) status = 'DEGRADED';
    return {
      network,
      label: NETWORK_META[network].label,
      status,
      successRate: rate === null ? null : Math.round(rate * 100),
      sampleSize: total,
      message:
        status === 'OUTAGE'
          ? maintenance
            ? 'Purchases are paused for scheduled maintenance.'
            : 'Most recent orders failed. Try again shortly.'
          : status === 'DEGRADED'
            ? 'Some recent orders failed. Delivery may take longer.'
            : total === 0
              ? 'No recent orders. Network looks clear.'
              : 'All recent orders completed successfully.',
    };
  });

  return ok({ checkedAt: new Date().toISOString(), maintenance, networks });
});
