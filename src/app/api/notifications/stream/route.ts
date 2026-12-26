import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { notifications } from '@/db/schema';
import { requireUser } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Server-Sent Events stream for real-time in-app notifications. Falls back to
 * polling automatically in the client if the connection drops.
 */
export async function GET() {
  const auth = await requireUser();
  const encoder = new TextEncoder();
  let closed = false;

  let timer: ReturnType<typeof setInterval> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let polling = false;

  const close = (controller?: ReadableStreamDefaultController<Uint8Array>) => {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    if (closeTimer) clearTimeout(closeTimer);
    timer = null;
    closeTimer = null;
    try {
      controller?.close();
    } catch {
      /* already closed */
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const [initial] = await db
        .select({ count: sql<number>`count(*)` })
        .from(notifications)
        .where(
          and(
            eq(notifications.tenantId, auth.tenant.id),
            eq(notifications.userId, auth.user.id),
            eq(notifications.channel, 'IN_APP'),
            isNull(notifications.readAt),
          ),
        );
      send('ready', { unread: Number(initial?.count ?? 0) });

      let lastSeen = new Date(Date.now() - 5000);
      timer = setInterval(async () => {
        // A slow DB query must not stack another poll on top of the previous
        // one; stacked handlers were a source of memory growth and duplicate
        // SSE events on shared hosting.
        if (closed || polling) return;
        polling = true;
        try {
          const rows = await db
            .select()
            .from(notifications)
            .where(
              and(
                eq(notifications.tenantId, auth.tenant.id),
                eq(notifications.userId, auth.user.id),
                eq(notifications.channel, 'IN_APP'),
                sql`${notifications.createdAt} > ${lastSeen.getTime()}`,
              ),
            )
            .orderBy(desc(notifications.createdAt))
            .limit(10);
          if (rows.length > 0) {
            lastSeen = new Date();
            send('notifications', rows);
          } else {
            send('ping', { at: Date.now() });
          }
        } catch {
          close(controller);
        } finally {
          polling = false;
        }
      }, 8000);
      timer.unref?.();

      closeTimer = setTimeout(() => close(controller), 60_000);
      closeTimer.unref?.();
    },
    cancel() {
      close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
