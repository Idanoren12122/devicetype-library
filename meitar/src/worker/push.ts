import { DurableObject } from 'cloudflare:workers';
import { Hono } from 'hono';
import { z } from 'zod';
import { requireUser } from './auth';
import { ApiError, DAY, type AppEnv, type Env } from './env';
import { b64url, fromB64, parseBody } from './util';

/* ------------------------------------------------------------------- VAPID */

export const pushEnabled = (env: Env) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const json64 = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));

/** Accepts the private key as a JWK `d` (32 bytes) or as PKCS#8, both base64 or base64url. */
async function signingKey(env: Env) {
  const secret = fromB64(env.VAPID_PRIVATE_KEY!);
  if (secret.length !== 32) return crypto.subtle.importKey('pkcs8', secret, ECDSA, false, ['sign']);
  const point = fromB64(env.VAPID_PUBLIC_KEY!); // 0x04 || x || y
  return crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64url(point.slice(1, 33)), y: b64url(point.slice(33, 65)), d: b64url(secret) }, ECDSA, false, ['sign']);
}

/** RFC 8292. The token names only the push service and our contact. */
async function vapidHeader(env: Env, audience: string) {
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const unsigned = `${json64({ typ: 'JWT', alg: 'ES256' })}.${json64({ aud: audience, exp, sub: env.VAPID_SUBJECT })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(env), new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${b64url(new Uint8Array(signature))}, k=${env.VAPID_PUBLIC_KEY}`;
}

/* --------------------------------------------------------------- endpoints */

const PUSH_HOSTS = ['push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com', 'notify.windows.com'];

/** We POST to this URL later, so only real push services are accepted (no SSRF). */
function isPushEndpoint(value: string, env: Env) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (env.PUSH_ALLOW_ORIGIN && url.origin === env.PUSH_ALLOW_ORIGIN) return true;
  return url.protocol === 'https:' && !url.port && !url.username && !url.password
    && PUSH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

/** Returns false when the subscription no longer exists. */
async function sendPush(env: Env, endpoint: string): Promise<boolean> {
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: await vapidHeader(env, new URL(endpoint).origin),
          TTL: '600',
          Urgency: 'high',
          Topic: 'meitar', // an undelivered push is replaced, not stacked
          'Content-Length': '0',
        },
      });
      status = response.status;
      await response.body?.cancel();
    } catch {
      // network error or timeout: retried below
    }
    if (status === 404 || status === 410) return false;
    if (status && status < 500) return true;
    if (attempt === 1) return true;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/* ---------------------------------------------------------- durable object */

/** One per user. Holds future timestamps, nothing else, and wakes up for the earliest. */
export class UserAlarm extends DurableObject<Env> {
  async schedule(userId: string, times: number[]) {
    await this.ctx.storage.put({ userId, times });
    await this.arm(times);
  }

  async read(): Promise<number[]> {
    return (await this.ctx.storage.get<number[]>('times')) ?? [];
  }

  async purge() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private arm(times: number[]) {
    return times[0] === undefined ? this.ctx.storage.deleteAlarm() : this.ctx.storage.setAlarm(times[0]);
  }

  override async alarm() {
    const now = Date.now();
    const times = await this.read();
    const left = times.filter((t) => t > now + 200);
    // Persist first: if sending fails midway, a retried alarm must not notify twice.
    await this.ctx.storage.put('times', left);
    await this.arm(left);
    const userId = await this.ctx.storage.get<string>('userId');
    if (!userId || left.length === times.length || !pushEnabled(this.env)) return;

    const { DB } = this.env;
    const { results } = await DB.prepare('SELECT endpoint FROM push_subscriptions WHERE user_id = ?1').bind(userId).all<{ endpoint: string }>();
    const alive = await Promise.all(results.map((r) => sendPush(this.env, r.endpoint)));
    const gone = results.filter((_, i) => !alive[i]).map((r) => r.endpoint);
    if (gone.length) {
      await DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?1 AND endpoint IN (SELECT value FROM json_each(?2))').bind(userId, JSON.stringify(gone)).run();
    }
  }
}

export const alarmOf = (env: Env, userId: string) => env.USER_ALARM.get(env.USER_ALARM.idFromName(userId));

/* ------------------------------------------------------------------ routes */

const MAX_SUBSCRIPTIONS = 10;
const HORIZON_MS = 60 * DAY;
const Endpoint = z.object({ endpoint: z.string().max(2000) }); // `keys` are ignored: no payload, nothing to encrypt

const ensureEnabled = (env: Env) => {
  if (!pushEnabled(env)) throw new ApiError(503, 'push_unavailable', 'Push notifications are not configured on this server.');
};

export const push = new Hono<AppEnv>()
  .use(requireUser)
  .get('/key', (c) => {
    ensureEnabled(c.env);
    return c.json({ key: c.env.VAPID_PUBLIC_KEY });
  })
  .post('/subscription', async (c) => {
    ensureEnabled(c.env);
    const { endpoint } = await parseBody(c, Endpoint);
    if (!isPushEndpoint(endpoint, c.env)) throw new ApiError(400, 'bad_endpoint', 'Unknown push service.');
    const { DB } = c.env;
    const userId = c.get('user').id;
    await DB.batch([
      // A browser keeps its endpoint when another person signs in on it, so the last one takes it over.
      DB.prepare(
        `INSERT INTO push_subscriptions (endpoint, user_id, created_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, created_at = excluded.created_at`,
      ).bind(endpoint, userId, Date.now()),
      DB.prepare(
        `DELETE FROM push_subscriptions WHERE user_id = ?1 AND endpoint NOT IN
         (SELECT endpoint FROM push_subscriptions WHERE user_id = ?1 ORDER BY created_at DESC LIMIT ${MAX_SUBSCRIPTIONS})`,
      ).bind(userId),
    ]);
    return c.json({ ok: true });
  })
  .delete('/subscription', async (c) => {
    const { endpoint } = await parseBody(c, Endpoint);
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1 AND user_id = ?2').bind(endpoint, c.get('user').id).run();
    return c.json({ ok: true });
  })
  .put('/schedule', async (c) => {
    const { at } = await parseBody(c, z.object({ at: z.array(z.number().int().nonnegative()).max(64) }));
    const now = Date.now();
    // A rest that ended while this request was in flight still fires; anything older is dropped.
    const times = [...new Set(at)].filter((t) => t > now - 5000 && t < now + HORIZON_MS).sort((a, b) => a - b);
    const userId = c.get('user').id;
    await alarmOf(c.env, userId).schedule(userId, times);
    return c.json({ at: times });
  });
