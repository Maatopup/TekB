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
      const timer = setInterval(async () => {
        if (closed) return;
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
          clearInterval(timer);
          if (!closed) controller.close();
        }
      }, 8000);

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      setTimeout(close, 60_000);
    },
    cancel() {
      closed = true;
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
