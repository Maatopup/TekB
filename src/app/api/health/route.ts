import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await db.run(sql`select 1`);
    return NextResponse.json({
      ok: true,
      service: 'tekb-vtu',
      time: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message },
      { status: 503 },
    );
  }
}
