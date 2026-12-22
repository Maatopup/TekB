import { lt, sql } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { rateLimitBuckets } from '@/db/schema';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Persistent fixed-window rate limiter. Backed by the database so limits are
 * shared across serverless instances (swap for Redis at scale).
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  tenantId?: string | null,
): Promise<RateLimitResult> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);

  const result = await withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(rateLimitBuckets)
      .where(sql`${rateLimitBuckets.key} = ${key}`)
      .limit(1);

    if (!existing || existing.resetAt.getTime() <= now.getTime()) {
      await tx
        .insert(rateLimitBuckets)
        .values({ key, tenantId: tenantId ?? null, count: 1, resetAt })
        .onConflictDoUpdate({
          target: rateLimitBuckets.key,
          set: { count: 1, resetAt, updatedAt: new Date() },
        });
      return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
    }

    const nextCount = existing.count + 1;
    await tx
      .update(rateLimitBuckets)
      .set({ count: nextCount, updatedAt: new Date() })
      .where(sql`${rateLimitBuckets.key} = ${key}`);

    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt.getTime() - now.getTime()) / 1000));
    return {
      allowed: nextCount <= limit,
      remaining: Math.max(0, limit - nextCount),
      retryAfterSeconds: nextCount <= limit ? 0 : retryAfterSeconds,
    };
  });

  if (Math.random() < 0.02) {
    // opportunistic cleanup, never on the critical path
    db.delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.resetAt, new Date(Date.now() - 86_400_000)))
      .catch(() => undefined);
  }

  return result;
}

export async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  tenantId?: string | null,
): Promise<void> {
  const result = await consumeRateLimit(key, limit, windowSeconds, tenantId);
  if (!result.allowed) {
    const { ApiError } = await import('./api');
    throw new ApiError(
      429,
      `Too many requests. Try again in ${result.retryAfterSeconds} seconds.`,
      'rate_limited',
      { retryAfterSeconds: result.retryAfterSeconds },
    );
  }
}
