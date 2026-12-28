import { Hono } from 'hono';
import pkg from '../../package.json';
import { account } from './account';
import { admin } from './admin';
import { ai } from './ai';
import { aiEnabled } from './ai-core';
import { auth } from './auth';
import { catalog } from './catalog';
import { ApiError, DAY, type AppEnv, type Env } from './env';
import { errors } from './errors';
import { foods } from './foods';
import { research } from './research';
import { push, pushEnabled } from './push';
import { csrf, securityHeaders } from './security';
import { invites, shares } from './social';
import { sync } from './sync';

export { UserAlarm } from './push';

const app = new Hono<AppEnv>().basePath('/api');

app.use(securityHeaders);

app.get('/health', (c) => {
  const ok = !!c.env.PEPPER;
  return c.json({ ok, now: Date.now(), version: pkg.version, features: { ai: aiEnabled(c.env), usda: !!c.env.FDC_API_KEY, push: pushEnabled(c.env) } }, ok ? 200 : 503);
});

// Fail closed: without the pepper every credential hash would be unkeyed.
app.use(async (c, next) => {
  if (!c.env.PEPPER || c.env.PEPPER.length < 16) throw new ApiError(503, 'server_misconfigured', 'The PEPPER secret is missing or shorter than 16 characters.');
  await next();
});
app.use(csrf);

app.route('/auth', auth);
app.route('/sync', sync);
app.route('/account', account);
app.route('/catalog', catalog);
app.route('/invites', invites);
app.route('/shares', shares);
app.route('/foods', foods);
app.route('/research', research);
app.route('/ai', ai);
app.route('/push', push);
app.route('/errors', errors);
app.route('/admin', admin);

app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404));

app.onError((error, c) => {
  if (error instanceof ApiError) {
    if (error.retryAfter) c.header('Retry-After', String(error.retryAfter));
    return c.json({ error: { code: error.code, message: error.message } }, error.status);
  }
  // No ids, codes or bodies. D1 messages name tables and constraints, never bound values; others could quote user data.
  const route = new URL(c.req.url).pathname.split('/').slice(0, 3).join('/');
  console.error(`${c.req.method} ${route} ${error.message.startsWith('D1_ERROR') ? error.message : error.name}`);
  return c.json({ error: { code: 'internal', message: 'Something went wrong.' } }, 500);
});

/** Daily retention sweep. */
async function sweep(env: Env, now: number) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(now),
    env.DB.prepare('DELETE FROM rate_limits WHERE reset_at <= ?1').bind(now),
    env.DB.prepare('DELETE FROM foods_cache WHERE expires_at <= ?1').bind(now),
    env.DB.prepare('DELETE FROM invites WHERE expires_at <= ?1').bind(now - 30 * DAY),
    env.DB.prepare('DELETE FROM client_errors WHERE last_at <= ?1').bind(now - 30 * DAY),
    env.DB.prepare('DELETE FROM ai_usage WHERE day < ?1').bind(new Date(now - 60 * DAY).toISOString().slice(0, 10)),
    env.DB.prepare('DELETE FROM ai_spend WHERE month < ?1').bind(new Date(now - 400 * DAY).toISOString().slice(0, 7)),
    // An overwritten version is only kept for a device that has not heard about it yet.
    env.DB.prepare('UPDATE records SET replaced = NULL WHERE replaced IS NOT NULL AND hlc < ?1').bind(String(now - 30 * DAY).padStart(13, '0')),
    env.DB.prepare('DELETE FROM audit WHERE at <= ?1').bind(now - 365 * DAY),
  ]);
}

export default {
  fetch: app.fetch,
  scheduled: (event, env) => sweep(env, event.scheduledTime),
} satisfies ExportedHandler<Env>;
