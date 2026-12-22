/** Embedded preview hosts (Arena workspace iframes) can block third-party cookies. */
export const PREVIEW_TOKEN_KEY = 'tekb.preview.session';
export const PREVIEW_HEADER = 'x-tekb-preview-session';

export function isPreviewHostname(hostname: string): boolean {
  return hostname.endsWith('.e2b.app');
}

export function readPreviewToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(PREVIEW_TOKEN_KEY);
    if (stored) return stored;
  } catch {
    /* storage can be blocked in third-party embeds */
  }
  try {
    const stored = window.sessionStorage.getItem(PREVIEW_TOKEN_KEY);
    if (stored) return stored;
  } catch {
    /* fall through to window.name */
  }
  return window.name.startsWith('tekb-preview:') ? window.name.slice('tekb-preview:'.length) : null;
}

export function storePreviewToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREVIEW_TOKEN_KEY, token);
    return;
  } catch {
    /* fall through */
  }
  try {
    window.sessionStorage.setItem(PREVIEW_TOKEN_KEY, token);
    return;
  } catch {
    /* fall through to window.name */
  }
  try {
    window.name = `tekb-preview:${token}`;
  } catch {
    /* the URL token still authenticates the first render */
  }
}

export function clearPreviewToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PREVIEW_TOKEN_KEY);
  } catch {
    /* ignore */
  }
  try {
    window.sessionStorage.removeItem(PREVIEW_TOKEN_KEY);
  } catch {
    /* ignore */
  }
  if (window.name.startsWith('tekb-preview:')) window.name = '';
}

/** True when the browser kept the non-HttpOnly CSRF cookie for this origin. */
export function cookiesAvailable(): boolean {
  if (typeof document === 'undefined') return true;
  return document.cookie.split(';').some((part) => part.trim().startsWith('tekb_csrf='));
}
