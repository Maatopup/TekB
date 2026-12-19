'use client';

import { useEffect } from 'react';
import { PREVIEW_HEADER, cookiesAvailable, readPreviewToken, storePreviewToken } from '@/lib/preview';

const REDIRECT_FLAG = 'tekb.preview.redirected';

/**
 * Embedded previews can block third-party cookies entirely, which would make
 * an otherwise successful login bounce back to /login. When that happens the
 * login form stores the signed session token in localStorage and reloads the
 * page with `?__preview=<token>`. This bridge forwards the token as a header
 * on every same-origin fetch (including Next.js RSC navigations); middleware
 * turns it into a session for that request.
 *
 * Everything here is inert outside *.e2b.app.
 */
export function PreviewSession() {
  useEffect(() => {
    // A server-side (no-JS) login redirects with `?__preview=<token>`; adopt it
    // so client-side navigations keep authenticating without cookies.
    const handoff = new URLSearchParams(window.location.search).get('__preview');
    if (handoff) storePreviewToken(handoff);

    const token = readPreviewToken();
    if (!token) return;

    const originalFetch = window.fetch.bind(window);
    if (!(window as typeof window & { __tekbPreviewPatched?: boolean }).__tekbPreviewPatched) {
      (window as typeof window & { __tekbPreviewPatched?: boolean }).__tekbPreviewPatched = true;
      window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const active = readPreviewToken();
        let url: URL | null = null;
        try {
          if (typeof input === 'string') url = new URL(input, window.location.href);
          else if (input instanceof URL) url = input;
          else if (input instanceof Request) url = new URL(input.url, window.location.href);
        } catch {
          url = null;
        }
        if (active && url && url.origin === window.location.origin) {
          const headers = new Headers(
            input instanceof Request ? input.headers : init?.headers,
          );
          if (!headers.has(PREVIEW_HEADER)) headers.set(PREVIEW_HEADER, active);
          if (input instanceof Request) return originalFetch(new Request(input, { headers }));
          return originalFetch(input, { ...init, headers });
        }
        return originalFetch(input, init);
      };
    }

    const cookiesBlocked = !cookiesAvailable();
    const url = new URL(window.location.href);
    if (cookiesBlocked && !url.searchParams.has('__preview') && !window.location.pathname.startsWith('/login')) {
      if (window.sessionStorage.getItem(REDIRECT_FLAG) === '1') return;
      window.sessionStorage.setItem(REDIRECT_FLAG, '1');
      url.searchParams.set('__preview', token);
      window.location.replace(url.toString());
    } else if (url.searchParams.has('__preview')) {
      window.sessionStorage.setItem(REDIRECT_FLAG, '1');
    }
  }, []);

  return null;
}
