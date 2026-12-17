import { PageHeader } from '@/components/page-header';
import { SupportContactsClient } from './support-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Support contacts' };

export default function AdminSupportPage() {
  return (
    <div>
      <PageHeader
        title="Support contacts"
        description="Manage the WhatsApp and phone contacts customers see for help. Changes appear instantly on the site."
      />
      <SupportContactsClient />
    </div>
  );
}
