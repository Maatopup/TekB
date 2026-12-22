import { eq } from 'drizzle-orm';
import { withTransaction } from '@/db';
import { users } from '@/db/schema';
import { requireUser, hashTransactionPin, verifyPassword } from '@/lib/auth';
import { ApiError, ok, parseJson, withApi } from '@/lib/api';
import { transactionPinSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  const body = await parseJson(request, transactionPinSchema);
  const valid = await verifyPassword(body.currentPassword, auth.user.passwordHash);
  if (!valid) throw new ApiError(403, 'Password is incorrect', 'invalid_password');
  const hash = await hashTransactionPin(body.pin);
  await withTransaction(async (tx) =>
    tx.update(users).set({ transactionPinHash: hash, updatedAt: new Date() }).where(eq(users.id, auth.user.id)),
  );
  return ok({ updated: true });
});
