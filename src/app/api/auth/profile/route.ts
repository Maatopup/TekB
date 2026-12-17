import { eq } from 'drizzle-orm';
import { withTransaction } from '@/db';
import { users } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { updateProfileSchema } from '@/lib/validation';
import { publicUser } from '@/lib/serializers';
import { normalizeNigerianPhone } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withApi(async (request) => {
  const auth = await requireUser();
  const body = await parseJson(request, updateProfileSchema);

  if (normalizeNigerianPhone(body.phone) !== body.phone) {
    throw new ApiError(422, 'Invalid phone number', 'invalid_phone');
  }
  const [updated] = await withTransaction(async (tx) =>
    tx
      .update(users)
      .set({
        firstName: body.firstName,
        lastName: body.lastName,
        notifyEmail: body.notifyEmail ?? auth.user.notifyEmail,
        notifySms: body.notifySms ?? auth.user.notifySms,
        notifyPush: body.notifyPush ?? auth.user.notifyPush,
        notifyWhatsapp: body.notifyWhatsapp ?? auth.user.notifyWhatsapp,
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.user.id))
      .returning(),
  );

  return ok({ user: publicUser(updated) });
});
