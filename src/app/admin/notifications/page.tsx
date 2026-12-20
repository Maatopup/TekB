import { PageHeader } from '@/components/page-header';
import { AdminNotificationsClient } from './notifications-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notifications' };

export default function AdminNotificationsPage() {
  return (
    <div>
      <PageHeader title="Notifications" description="Inspect deliveries across channels, preview the Brevo email template and broadcast announcements to customers." />
      <AdminNotificationsClient />
    </div>
  );
}
