import type { MiddlewareHandler } from 'hono';
import { ApiError, type AppEnv } from './env';

/** Headers for API responses. Static assets get theirs from public/_headers. */
const HEADERS: Record<string, string> = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(HEADERS)) c.res.headers.set(name, value);
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
};

const isLocal = (hostname: string) => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

/** CSRF: a custom header (forces a CORS preflight, which we never answer) plus a same-origin Origin. */
export const csrf: MiddlewareHandler<AppEnv> = async (c, next) => {
  const url = new URL(c.req.url);
  if (url.protocol !== 'https:' && !isLocal(url.hostname)) throw new ApiError(403, 'https_required', 'Use HTTPS.');
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const origin = c.req.header('origin');
    // The Vite dev server proxies /api from another localhost port.
    const sameOrigin = origin === url.origin || (isLocal(url.hostname) && !!origin && URL.canParse(origin) && isLocal(new URL(origin).hostname));
    if (!sameOrigin || c.req.header('x-meitar') !== '1') throw new ApiError(403, 'csrf', 'Cross-site request refused.');
  }
  await next();
};
