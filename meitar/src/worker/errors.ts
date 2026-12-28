import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './env';
import { ipKey, limit } from './ratelimit';
import { parseBody, sha256 } from './util';

const MAX_GROUPS = 2000;

/** Crash text can quote what the user typed, so anything that could be personal is masked. */
export function scrub(text: string, max: number) {
  return text
    .slice(0, max * 4)
    .replace(/\S+@\S+/g, '<email>')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/(["'`“”])(?:(?!\1).)*\1/g, '<text>')
    .replace(/([?#])\S*/g, '$1')
    .replace(/[^\x20-\x7e]+(?: +[^\x20-\x7e]+)*/g, '?') // no Hebrew (or any other non-ASCII) free text
    .replace(/\d+(?:[.,]\d+)*\s*(?:kg|kgs|lb|lbs|g|mg|ml|l|kcal|cal|cm|mm|reps?|sets?|%)?(?![a-z])/gi, '#')
    .slice(0, max);
}

const Report = z.object({ name: z.string(), message: z.string(), version: z.string(), where: z.string() });

export const errors = new Hono<AppEnv>().post('/', async (c) => {
  await limit(c, ['errors_ip', await ipKey(c)]);
  const report = await parseBody(c, Report);
  const name = scrub(report.name, 60);
  const message = scrub(report.message, 300);
  const version = report.version.replace(/[^\w.+-]/g, '').slice(0, 20);
  // Links carry a code after the first segment; the name of the screen is enough.
  const place = scrub(report.where.replace(/^(\/[is])\/.*/, '$1/:code'), 120);
  const id = (await sha256(JSON.stringify([name, message, version, place]))).slice(0, 24);
  await c.env.DB.prepare(
    `INSERT INTO client_errors (id, name, message, version, place, n, first_at, last_at)
     SELECT ?1, ?2, ?3, ?4, ?5, 1, ?6, ?6
     WHERE EXISTS (SELECT 1 FROM client_errors WHERE id = ?1) OR (SELECT COUNT(*) FROM client_errors) < ${MAX_GROUPS}
     ON CONFLICT (id) DO UPDATE SET n = n + 1, last_at = excluded.last_at`,
  ).bind(id, name, message, version, place, Date.now()).run();
  return c.json({ ok: true }, 202);
});
