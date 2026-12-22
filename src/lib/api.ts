import { NextResponse } from 'next/server';
import { z } from 'zod';
import { env } from './env';
import { zodMessage } from './validation';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'api_error', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(status: number, message: string, code = 'api_error', details?: unknown) {
  return NextResponse.json({ ok: false, error: { message, code, details } }, { status });
}

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/**
 * Wraps API handlers with consistent error mapping and security logging.
 * Never leaks stack traces to clients.
 */
export function withApi<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      assertSameOrigin(request);
      return await handler(request, context);
    } catch (error) {
      if (error instanceof ApiError) {
        return fail(error.status, error.message, error.code, error.details);
      }
      if (error instanceof z.ZodError) {
        return fail(422, zodMessage(error), 'validation_error', error.issues);
      }
      const sqliteMessage = [
        (error as Error).message,
        (error as { cause?: { message?: string } }).cause?.message,
      ]
        .filter(Boolean)
        .join(' ');
      if (/UNIQUE constraint failed/i.test(sqliteMessage)) {
        return fail(
          409,
          'This record already exists. Check the code and try again, or edit the existing record.',
          'duplicate_record',
        );
      }
      console.error('[api]', request.method, new URL(request.url).pathname, error);
      return fail(500, 'Something went wrong. Please try again.', 'internal_error');
    }
  };
}

export async function parseJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, 'Invalid JSON body', 'invalid_json');
  }
  return schema.parse(body);
}

export function searchParam(request: Request, key: string): string | null {
  return new URL(request.url).searchParams.get(key);
}

export function paginationParams(request: Request, defaultLimit = 20) {
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? defaultLimit) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}

export function requestIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? '127.0.0.1';
}

export function userAgent(request: Request): string {
  return request.headers.get('user-agent')?.slice(0, 300) ?? 'unknown';
}

const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * CSRF defence for cookie-authenticated mutations. Webhooks call their own
 * handlers and do not pass through this wrapper.
 */
export function assertSameOrigin(request: Request): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return;
  const origin = request.headers.get('origin');
  if (!origin) return; // native clients / server-to-server + SameSite cookie
  if (origin === 'capacitor://localhost' || origin === 'ionic://localhost') return;
  try {
    const originHost = new URL(origin).host;
    const requestHost = request.headers.get('host') ?? new URL(request.url).host;
    if (originHost === requestHost) return;
    if (env.isProd && EXTRA_ORIGINS.includes(origin)) return;
    if (!env.isProd && (originHost === 'localhost:3000' || originHost.endsWith('.e2b.app'))) return;
  } catch {
    /* fallthrough */
  }
  throw new ApiError(403, 'Request blocked: origin mismatch', 'csrf_origin');
}

export function publicUrl(path: string): string {
  return `${env.appUrl.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

export function clientIpHeaders(request: Request): { ip: string; ua: string } {
  return { ip: requestIp(request), ua: userAgent(request) };
}
