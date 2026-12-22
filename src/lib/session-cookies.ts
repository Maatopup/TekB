import { cookies } from 'next/headers';
import { CSRF_COOKIE, SESSION_COOKIE, sessionCookieOptions } from './auth';
import { env } from './env';

export async function setSessionCookies(input: { token: string; expiresAt: Date; csrfToken: string }) {
  const store = await cookies();
  store.set({ ...sessionCookieOptions(input.expiresAt), value: input.token });
  const crossSite = env.isProd || process.env.COOKIE_SECURE === 'true';
  store.set({
    name: CSRF_COOKIE,
    value: input.csrfToken,
    httpOnly: false,
    sameSite: crossSite ? 'none' : 'lax',
    secure: crossSite,
    partitioned: crossSite,
    path: '/',
    expires: input.expiresAt,
  });
}

export async function clearSessionCookies() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(CSRF_COOKIE);
}
