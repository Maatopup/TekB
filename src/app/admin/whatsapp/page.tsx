import Link from 'next/link';
import { UsersRound } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { WhatsappClient } from './whatsapp-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'WhatsApp bot' };

export default function AdminWhatsappPage() {
  return (
    <div>
      <PageHeader
        title="WhatsApp bot & transaction console"
        description="Set the bot's contact details, connect the WhatsApp Cloud API, and complete real test or live transactions from this dashboard."
        actions={<Link href="/admin/support" className="btn-outline btn-sm"><UsersRound className="h-3.5 w-3.5" /> Support contacts</Link>}
      />
      <WhatsappClient />
    </div>
  );
}
