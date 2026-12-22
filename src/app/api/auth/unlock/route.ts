import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { withTransaction } from '@/db';
import { sessions } from '@/db/schema';
import { requireUser, verifyTransactionPin } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { consumeRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const unlockSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, 'Enter your 4-digit transaction PIN'),
});

/**
 * Re-opens an idle-locked dashboard. The PIN is verified server-side and the
 * session's activity clock is stamped so other tabs can trust the unlock.
 */
export const POST = withApi(async (request) => {
  const auth = await requireUser();
  const body = await parseJson(request, unlockSchema);

  if (!auth.user.transactionPinHash) {
    throw new ApiError(
      428,
      'No transaction PIN is set on this account. Set one in Profile & security, then unlock.',
      'pin_not_set',
    );
  }

  const ip = requestIp(request);
  const limit = await consumeRateLimit(
    `unlock:${auth.tenant.id}:${auth.user.id}:${ip}`,
    8,
    5 * 60,
    auth.tenant.id,
  );
  if (!limit.allowed) {
    throw new ApiError(
      429,
      `Too many PIN attempts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minute(s).`,
      'rate_limited',
    );
  }

  const valid = await verifyTransactionPin(body.pin, auth.user.transactionPinHash);
  if (!valid) {
    throw new ApiError(403, 'Incorrect transaction PIN', 'invalid_pin');
  }

  await withTransaction(async (tx) =>
    tx
      .update(sessions)
      .set({ lastSeenAt: new Date() })
      .where(eq(sessions.id, auth.session.id)),
  );

  return ok({ unlocked: true });
});
