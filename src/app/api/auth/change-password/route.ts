import { eq } from 'drizzle-orm';
import { withTransaction } from '@/db';
import { users } from '@/db/schema';
import { requireUser, hashPassword, verifyPassword, revokeAllSessions } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { changePasswordSchema } from '@/lib/validation';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  const body = await parseJson(request, changePasswordSchema);
  const valid = await verifyPassword(body.currentPassword, auth.user.passwordHash);
  if (!valid) throw new ApiError(403, 'Current password is incorrect', 'invalid_password');

  const passwordHash = await hashPassword(body.newPassword);
  await withTransaction(async (tx) =>
    tx.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, auth.user.id)),
  );
  await revokeAllSessions(auth.user.id, auth.session.id);
  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'auth.password_changed',
  });
  return ok({ updated: true });
});
