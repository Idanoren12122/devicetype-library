import { Hono } from 'hono';
import { z } from 'zod';
import { Catalog } from '../shared/model';
import { budgetMicros, spentThisMonth } from './ai-core';
import { requireAdmin, requireUser } from './auth';
import { currentCatalog } from './catalog';
import { ApiError, DAY, type AppEnv, type Ctx } from './env';
import { stripProgram } from './social';
import { parseBody } from './util';

const KEEP_CATALOGS = 20;

const audit = (c: Ctx, action: string, targetId: string | null, detail = '') =>
  c.env.DB.prepare('INSERT INTO audit (at, admin_id, action, target_id, detail) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(Date.now(), c.get('user').id, action, targetId, detail);

/** Account metadata and counts only. Nothing here may ever select records.data. */
export const admin = new Hono<AppEnv>()
  .use(requireUser, requireAdmin)

  .get('/overview', async (c) => {
    const now = Date.now();
    const { DB } = c.env;
    const [totals, log] = await DB.batch([
      DB.prepare(
        `SELECT (SELECT COUNT(*) FROM users) AS users,
                (SELECT COUNT(*) FROM users WHERE seen_at > ?1) AS active7d,
                (SELECT COUNT(*) FROM users WHERE disabled = 1) AS disabled,
                (SELECT COALESCE(SUM(bytes), 0) FROM users) AS storedBytes,
                (SELECT COUNT(*) FROM shares) AS shares,
                (SELECT COUNT(*) FROM invites WHERE uses < max_uses AND expires_at > ?2) AS openInvites,
                (SELECT COALESCE(SUM(calls + scans), 0) FROM ai_usage WHERE day = ?3) AS aiCallsToday,
                (SELECT COALESCE(SUM(n), 0) FROM client_errors) AS errors`,
      ).bind(now - 7 * DAY, now, new Date(now).toISOString().slice(0, 10)),
      DB.prepare('SELECT at, admin_id AS adminId, action, target_id AS targetId, detail FROM audit ORDER BY id DESC LIMIT 20'),
    ]);
    return c.json({ ...(totals!.results[0] as object), catalogVersion: (await currentCatalog(c.env)).version,
      aiSpend: { usd: (await spentThisMonth(c.env)) / 1e6, limitUsd: budgetMicros(c.env) / 1e6 }, audit: log!.results });
  })

  .get('/users', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT id, username, name, role, disabled, created_at AS createdAt, seen_at AS seenAt, bytes FROM users ORDER BY created_at DESC LIMIT 1000',
    ).all<{ disabled: number }>();
    return c.json({ users: results.map((u) => ({ ...u, disabled: !!u.disabled })) });
  })

  .post('/users/:id/disabled', async (c) => {
    const { disabled } = await parseBody(c, z.object({ disabled: z.boolean() }));
    const id = c.req.param('id');
    if (id === c.get('user').id) throw new ApiError(400, 'bad_request', 'You cannot disable your own account.');
    const { DB } = c.env;
    const result = await DB.prepare('UPDATE users SET disabled = ?2 WHERE id = ?1').bind(id, disabled ? 1 : 0).run();
    if (!result.meta.changes) throw new ApiError(404, 'not_found', 'No such user.');
    await DB.batch([
      audit(c, disabled ? 'user.disable' : 'user.enable', id),
      ...(disabled ? [DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id)] : []),
    ]);
    return c.json({ ok: true });
  })

  /** `version` in the body must be the version being replaced; the server assigns the next one, and those of the templates. */
  .put('/catalog', async (c) => {
    const body = await parseBody(c, Catalog, 1_500_000);
    const version = body.version + 1;
    const { DB } = c.env;
    const live = new Map((await currentCatalog(c.env)).templates.map((t) => [t.id, t]));
    // Highest number each template ever had in the kept catalogs, so one that was removed and returns does not start over.
    const { results } = await DB.prepare(
      `SELECT t.value ->> '$.id' AS id, MAX(COALESCE(t.value ->> '$.version', 1)) AS version
       FROM catalog c, json_each(c.data, '$.templates') t GROUP BY 1`,
    ).all<{ id: string; version: number }>();
    const highest = new Map(results.map((r) => [r.id, r.version]));
    const templates = body.templates.map(({ id, description, program: draft }) => {
      const program = stripProgram(draft, true);
      const old = live.get(id);
      const same = old && JSON.stringify(stripProgram(old.program, true)) === JSON.stringify(program);
      return { id, version: same ? old.version ?? 1 : (highest.get(id) ?? 0) + 1, description, program };
    });
    const next: Catalog = { ...body, version, templates };
    const result = await DB.prepare(
      'INSERT INTO catalog (version, data, created_at) SELECT ?1, ?2, ?3 WHERE COALESCE((SELECT MAX(version) FROM catalog), 1) = ?4',
    ).bind(version, JSON.stringify(next), Date.now(), body.version).run();
    if (!result.meta.changes) throw new ApiError(409, 'conflict', 'The catalog changed meanwhile. Reload it first.');
    await DB.batch([
      audit(c, 'catalog.publish', null, `v${version}`),
      DB.prepare('DELETE FROM catalog WHERE version <= ?1').bind(version - KEEP_CATALOGS),
    ]);
    return c.json(next);
  })

  .get('/errors', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT id, name, message, version, place AS "where", n AS count, first_at AS firstAt, last_at AS lastAt FROM client_errors ORDER BY last_at DESC LIMIT 200',
    ).all();
    return c.json({ errors: results });
  });
