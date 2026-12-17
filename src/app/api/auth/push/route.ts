import { eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { pushSubscriptions, deviceTokens } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { ok, parseJson, withApi } from '@/lib/api';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  subscription: z
    .object({
      endpoint: z.string().url(),
      keys: z.object({ p256dh: z.string(), auth: z.string() }),
    })
    .optional(),
  deviceToken: z.string().max(500).optional(),
});

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  const body = await parseJson(request, schema);

  if (body.subscription) {
    const existing = await db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, body.subscription.endpoint))
      .limit(1);
    if (existing.length === 0) {
      await withTransaction(async (tx) =>
        tx.insert(pushSubscriptions).values({
          userId: auth.user.id,
          endpoint: body.subscription!.endpoint,
          p256dh: body.subscription!.keys.p256dh,
          auth: body.subscription!.keys.auth,
          userAgent: request.headers.get('user-agent')?.slice(0, 250) ?? null,
        }),
      );
    }
  }

  if (body.deviceToken) {
    await withTransaction(async (tx) =>
      tx
        .insert(deviceTokens)
        .values({ userId: auth.user.id, token: body.deviceToken!, platform: 'ANDROID' })
        .onConflictDoNothing(),
    );
  }

  return ok({ subscribed: true });
});
