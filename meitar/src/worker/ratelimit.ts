import { ApiError, DAY, type Ctx } from './env';
import { hmac } from './util';

const WINDOWS = {
  // Per IP + account stops guessing without letting a stranger easily lock the owner out;
  // the wider per-account bucket caps distributed guessing.
  auth_ip: { max: 30, ms: 15 * 60_000 },
  auth_pair: { max: 10, ms: 15 * 60_000 },
  auth_user: { max: 60, ms: 15 * 60_000 },
  register_ip: { max: 10, ms: 60 * 60_000 },
  errors_ip: { max: 10, ms: 60_000 },
  foods_user: { max: 40, ms: 60_000 },
  research_user: { max: 12, ms: 60_000 },
  ai_user: { max: 20, ms: 60_000 },
} as const;
export type Bucket = keyof typeof WINDOWS;

const statement = (c: Ctx, bucket: Bucket, key: string, now: number) =>
  c.env.DB.prepare(
    `INSERT INTO rate_limits (k, n, reset_at) VALUES (?1, 1, ?2)
     ON CONFLICT (k) DO UPDATE SET
       n = CASE WHEN reset_at <= ?3 THEN 1 ELSE n + 1 END,
       reset_at = CASE WHEN reset_at <= ?3 THEN excluded.reset_at ELSE reset_at END
     RETURNING n, reset_at`,
  ).bind(`${bucket}|${key}`, now + WINDOWS[bucket].ms, now);

/** Counts one hit in every bucket (one D1 round trip) and throws 429 when any is over its limit. */
export async function limit(c: Ctx, ...hits: [Bucket, string][]) {
  const now = Date.now();
  const results = await c.env.DB.batch<{ n: number; reset_at: number }>(hits.map(([bucket, key]) => statement(c, bucket, key, now)));
  results.forEach((result, i) => {
    const row = result.results[0];
    if (row && row.n > WINDOWS[hits[i]![0]].max) {
      throw new ApiError(429, 'rate_limited', 'Too many attempts. Try again later.', Math.ceil((row.reset_at - now) / 1000));
    }
  });
}

/** Keyed, daily-rotating hash, so the table never holds an address. IPv6 is cut to its /64. */
export function ipKey(c: Ctx) {
  const ip = c.req.header('cf-connecting-ip') ?? 'local';
  const network = ip.includes(':') ? expandV6(ip).slice(0, 4).join(':') : ip;
  return hashKey(c, `ip|${Math.floor(Date.now() / DAY)}|${network}`);
}

export const hashKey = async (c: Ctx, text: string) => (await hmac(c.env.PEPPER!, text)).slice(0, 32);

function expandV6(ip: string) {
  const [head = '', tail] = ip.split('::');
  const left = head.split(':').filter(Boolean);
  if (tail === undefined) return left;
  const right = tail.split(':').filter(Boolean);
  return [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
}
