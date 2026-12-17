import { PageHeader } from '@/components/page-header';
import { AdminNotificationsClient } from './notifications-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notifications' };

export default function AdminNotificationsPage() {
  return (
    <div>
      <PageHeader title="Notifications" description="Inspect every delivery across channels and broadcast announcements to your customers." />
      <AdminNotificationsClient />
    </div>
  );
}
