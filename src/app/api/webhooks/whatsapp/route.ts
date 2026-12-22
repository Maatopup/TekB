import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { providers, tenants } from '@/db/schema';
import { decryptJson } from '@/lib/crypto';
import { env } from '@/lib/env';
import { hmacSha256Hex, timingSafeEqual } from '@/lib/crypto';
import { handleWhatsappWebhook } from '@/lib/services/whatsapp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Meta webhook verification handshake. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  if (mode !== 'subscribe' || !token) {
    return new Response('Bad request', { status: 400 });
  }

  if (token === env.whatsapp.verifyToken) {
    return new Response(challenge ?? '', { status: 200 });
  }

  const rows = await db
    .select()
    .from(providers)
    .where(and(eq(providers.adapterKey, 'whatsapp'), eq(providers.kind, 'MESSAGING')));
  for (const provider of rows) {
    const creds = decryptJson<{ verifyToken?: string }>(provider.credentialsEncrypted, {});
    if (creds.verifyToken && creds.verifyToken === token) {
      return new Response(challenge ?? '', { status: 200 });
    }
  }

  return new Response('Forbidden', { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const payload = (() => {
    try {
      return JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return null;
    }
  })();
  if (!payload) return Response.json({ ok: false }, { status: 400 });

  const signature = request.headers.get('x-hub-signature-256');
  const secrets = new Set<string>();
  if (env.whatsapp.appSecret) secrets.add(env.whatsapp.appSecret);

  const messagingProviders = await db
    .select()
    .from(providers)
    .where(and(eq(providers.adapterKey, 'whatsapp'), eq(providers.kind, 'MESSAGING')));
  for (const provider of messagingProviders) {
    const creds = decryptJson<{ appSecret?: string }>(provider.credentialsEncrypted, {});
    if (creds.appSecret) secrets.add(creds.appSecret);
  }

  if (secrets.size > 0) {
    if (!signature) return Response.json({ ok: false, error: 'missing signature' }, { status: 401 });
    const provided = signature.replace('sha256=', '');
    const valid = Array.from(secrets).some((secret) =>
      timingSafeEqual(hmacSha256Hex(secret, rawBody), provided),
    );
    if (!valid) return Response.json({ ok: false, error: 'invalid signature' }, { status: 401 });
  } else if (env.isProd) {
    console.warn('[whatsapp] no app secret configured — rejecting webhook in production');
    return Response.json({ ok: false, error: 'not configured' }, { status: 503 });
  }

  try {
    const result = await handleWhatsappWebhook(payload as never);
    return Response.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    console.error('[whatsapp webhook]', (error as Error).message);
    return Response.json({ ok: false }, { status: 500 });
  }
}

void tenants;
void inArray;
