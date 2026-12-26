import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { sessions } from '@/db/schema';
import { getAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { ProfileTabs } from '@/components/profile/profile-tabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile & security' };

export default async function ProfilePage() {
  const auth = await getAuth();
  if (!auth) return null;
  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.userId, auth.user.id), isNull(sessions.revokedAt)))
    .orderBy(desc(sessions.lastSeenAt))
    .limit(20);

  return (
    <div>
      <PageHeader
        title="Profile & security"
        description="Manage your details, password, transaction PIN and signed-in devices."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Profile' }]}
      />
      <ProfileTabs
        user={{
          firstName: auth.user.firstName,
          lastName: auth.user.lastName,
          email: auth.user.email,
          phone: auth.user.phone,
          notifyEmail: auth.user.notifyEmail,
          notifySms: auth.user.notifySms,
          notifyPush: auth.user.notifyPush,
          notifyWhatsapp: auth.user.notifyWhatsapp,
          shippingName: auth.user.shippingName,
          shippingPhone: auth.user.shippingPhone,
          shippingStreet: auth.user.shippingStreet,
          shippingCity: auth.user.shippingCity,
          shippingState: auth.user.shippingState,
          hasPin: Boolean(auth.user.transactionPinHash),
          createdAt: auth.user.createdAt.toISOString(),
          kycStatus: auth.user.kycStatus,
        }}
        sessions={rows.map((row) => ({
          id: row.id,
          platform: row.platform,
          ip: row.ip,
          userAgent: row.userAgent,
          createdAt: row.createdAt.toISOString(),
          lastSeenAt: row.lastSeenAt ? row.lastSeenAt.toISOString() : null,
          current: row.id === auth.session.id,
        }))}
      />
    </div>
  );
}
