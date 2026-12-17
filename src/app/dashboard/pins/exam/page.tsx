import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { pinProducts } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { getWalletForUser } from '@/lib/services/wallet';
import { pinStock } from '@/lib/services/pins';
import { PageHeader } from '@/components/page-header';
import { Alert, Card } from '@/components/ui';
import { BuyPinGrid } from '@/components/purchase/buy-pin-grid';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Exam PINs' };

export default async function ExamPinsPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const [rows, stock, wallet] = await Promise.all([
    db
      .select()
      .from(pinProducts)
      .where(and(eq(pinProducts.tenantId, auth.tenant.id), eq(pinProducts.service, 'EXAM_PIN'), eq(pinProducts.isActive, true)))
      .orderBy(asc(pinProducts.sortOrder)),
    pinStock(auth.tenant.id),
    getWalletForUser(auth.tenant.id, auth.user.id),
  ]);

  return (
    <div>
      <PageHeader
        title="Exam result checker PINs"
        description="WAEC, NECO and JAMB result checker PINs for yourself, family or students."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Exam PINs' }]}
      />
      <Alert tone="info" className="mb-5">
        Each PIN is sold once and is valid for a single result check. Confirm the exam body before buying.
      </Alert>
      <Card className="p-4 sm:p-6">
        <BuyPinGrid
          service="EXAM_PIN"
          balance={wallet.balance}
          products={rows.map((row) => ({
            id: row.id,
            code: row.code,
            name: row.name,
            description: row.description,
            faceValue: row.faceValue,
            price: row.price,
            source: row.source,
            stock: stock.get(row.id) ?? 0,
          }))}
        />
      </Card>
    </div>
  );
}
