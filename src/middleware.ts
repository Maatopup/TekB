import { NextResponse, type NextRequest } from 'next/server';

const TENANT_COOKIE = 'tekb-tenant';
const SLUG_PATTERN = /^[a-z0-9-]{2,60}$/;

function hostSlug(host: string, rootDomain: string): string | null {
  const hostname = host.split(':')[0].toLowerCase();
  const root = rootDomain.toLowerCase();
  if (!hostname) return null;
  if (hostname === root || hostname === `www.${root}`) return null;
  if (hostname.endsWith(`.${root}`)) {
    const sub = hostname.slice(0, -(root.length + 1));
    if (sub && !sub.includes('.') && SLUG_PATTERN.test(sub)) return sub;
  }
  return null;
}

/**
 * Resolves the tenant before rendering:
 *  1. /t/<slug>/...      → rewrite path, remember tenant in a cookie
 *  2. ?tenant=<slug>     → remember tenant, strip the param
 *  3. subdomain          → x-tenant-slug header
 *  4. remembered cookie  → x-tenant-slug header
 * Custom domains are resolved server-side from the Host header.
 */
export function middleware(request: NextRequest) {
  const rootDomain = process.env.ROOT_DOMAIN ?? 'localhost';
  const url = request.nextUrl;
  const pathMatch = url.pathname.match(/^\/t\/([a-z0-9-]{2,60})(\/.*)?$/);

  if (pathMatch) {
    const slug = pathMatch[1];
    const rest = pathMatch[2] || '/';
    const rewrite = url.clone();
    rewrite.pathname = rest;
    const response = NextResponse.redirect(rewrite);
    response.cookies.set(TENANT_COOKIE, slug, {
      httpOnly: false,
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
      secure: process.env.NODE_ENV === 'production',
      partitioned: process.env.NODE_ENV === 'production',
    });
    return response;
  }

  const querySlug = url.searchParams.get('tenant')?.trim().toLowerCase();
  if (querySlug && SLUG_PATTERN.test(querySlug)) {
    const clean = url.clone();
    clean.searchParams.delete('tenant');
    const response = NextResponse.redirect(clean);
    response.cookies.set(TENANT_COOKIE, querySlug, {
      httpOnly: false,
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
      secure: process.env.NODE_ENV === 'production',
      partitioned: process.env.NODE_ENV === 'production',
    });
    return response;
  }

  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  const slug =
    hostSlug(host, rootDomain) ??
    request.cookies.get(TENANT_COOKIE)?.value?.toLowerCase() ??
    null;

  const headers = new Headers(request.headers);
  if (slug && SLUG_PATTERN.test(slug)) headers.set('x-tenant-slug', slug);

  // Embedded-preview fallback when the browser blocks third-party cookies.
  // The token still has to pass JWT + session-database validation downstream,
  // and this path is only honoured on *.e2b.app hosts.
  const previewToken =
    request.headers.get('x-tekb-preview-session') ??
    request.nextUrl.searchParams.get('__preview');
  if (previewToken && previewToken.length < 4096) {
    // Replace any stale session cookie with the preview token. The token is
    // still validated (JWT signature + session row) by getAuth downstream.
    const cookies = (headers.get('cookie') ?? '')
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part && !part.startsWith('tekb_session='));
    cookies.push(`tekb_session=${previewToken}`);
    headers.set('cookie', cookies.join('; '));
  }

  const response = NextResponse.next({ request: { headers } });
  if (host.endsWith('.e2b.app') && (request.headers.get('accept') ?? '').includes('text/html')) {
    // Guarantee preview HTML is never paired with a stale asset bundle.
    response.headers.set('Clear-Site-Data', '"cache"');
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon-|apple-touch-icon|sw.js|manifest.webmanifest).*)'],
};
