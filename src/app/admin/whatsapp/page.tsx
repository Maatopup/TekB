import { PageHeader } from '@/components/page-header';
import { WhatsappClient } from './whatsapp-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'WhatsApp bot' };

export default function AdminWhatsappPage() {
  return (
    <div>
      <PageHeader
        title="WhatsApp transaction bot"
        description="Connect the WhatsApp Cloud API and let registered customers buy data, airtime and more with their wallet."
      />
      <WhatsappClient />
    </div>
  );
}
