import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { notifications } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { NotificationList } from '@/components/notifications/notification-list';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const rows = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.tenantId, auth.tenant.id),
        eq(notifications.userId, auth.user.id),
        eq(notifications.channel, 'IN_APP'),
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(60);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description="Transaction alerts, wallet credits and account updates."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Notifications' }]}
      />
      <NotificationList
        initial={rows.map((row) => ({
          id: row.id,
          title: row.title,
          body: row.body,
          event: row.event,
          readAt: row.readAt ? row.readAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
