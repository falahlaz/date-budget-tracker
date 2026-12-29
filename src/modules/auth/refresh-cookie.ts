import { ConfigService } from '@nestjs/config';
import { CookieOptions } from 'express';
import { Env } from '@/config/env.schema';

export const REFRESH_COOKIE = 'refresh_token';

/**
 * The refresh token is httpOnly so no script can read it, and scoped to /api/auth so it
 * is only ever sent to the two endpoints that consume it.
 *
 * Secure defaults to on in production but stays overridable, because it is a property of
 * how the app is *served*, not of NODE_ENV: a production build reached over plain HTTP
 * (a LAN deploy with no TLS terminator) would have this cookie silently dropped by the
 * browser, and the only visible symptom is that every reload lands back on /login.
 *
 * Clearing the cookie needs these same options, which is why it lives outside the auth
 * controller: deleting the account clears it too.
 */
export function refreshCookieOptions(config: ConfigService<Env, true>): CookieOptions {
  const explicitSecure = config.get('COOKIE_SECURE', { infer: true });

  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: explicitSecure ?? config.get('NODE_ENV', { infer: true }) === 'production',
    path: '/api/auth',
  };
}
