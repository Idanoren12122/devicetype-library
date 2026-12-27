import { Hono } from 'hono';
import { z } from 'zod';
import { SharedProgram } from '../shared/model';
import { requireUser } from './auth';
import { ApiError, DAY, type AppEnv } from './env';
import { parseBody, randomCode, readJson } from './util';

const MAX_INVITES = 20;
const MAX_SHARES = 50;
const MAX_SHARE_BYTES = 200_000;

const codeParam = (code: string) => code.toLowerCase().slice(0, 40);
const notFound = () => new ApiError(404, 'not_found', 'Not found.');

interface InviteRow { code: string; uses: number; max_uses: number; expires_at: number }
const invite = (r: InviteRow) => ({ code: r.code, uses: r.uses, maxUses: r.max_uses, expiresAt: r.expires_at });

export const invites = new Hono<AppEnv>()
  .get('/', requireUser, async (c) => {
    const { results } = await c.env.DB.prepare('SELECT code, uses, max_uses, expires_at FROM invites WHERE user_id = ?1 ORDER BY created_at DESC')
      .bind(c.get('user').id).all<InviteRow>();
    return c.json({ invites: results.map(invite) });
  })
  .post('/', requireUser, async (c) => {
    const { maxUses, days } = await parseBody(c, z.object({
      maxUses: z.number().int().min(1).max(10).default(1), days: z.number().int().min(1).max(60).default(14),
    }));
    const now = Date.now();
    const row: InviteRow = { code: randomCode(12), uses: 0, max_uses: maxUses, expires_at: now + days * DAY };
    const result = await c.env.DB.prepare(
      `INSERT INTO invites (code, user_id, max_uses, created_at, expires_at)
       SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM invites WHERE user_id = ?2 AND uses < max_uses AND expires_at > ?4) < ${MAX_INVITES}`,
    ).bind(row.code, c.get('user').id, maxUses, now, row.expires_at).run();
    if (!result.meta.changes) throw new ApiError(409, 'too_many', 'Too many open invitations. Delete one first.');
    return c.json(invite(row), 201);
  })
  .delete('/:code', requireUser, async (c) => {
    const result = await c.env.DB.prepare('DELETE FROM invites WHERE code = ?1 AND user_id = ?2').bind(codeParam(c.req.param('code')), c.get('user').id).run();
    if (!result.meta.changes) throw notFound();
    return c.json({ ok: true });
  })
  .get('/:code', async (c) => {
    const row = await c.env.DB.prepare(
      `SELECT u.name FROM invites i JOIN users u ON u.id = i.user_id
       WHERE i.code = ?1 AND i.uses < i.max_uses AND i.expires_at > ?2 AND u.disabled = 0`,
    ).bind(codeParam(c.req.param('code')), Date.now()).first<{ name: string }>();
    return c.json({ valid: !!row, from: row?.name ?? null });
  });

/**
 * Structure only, built field by field so that nothing new can slip through. Notes, machine ids and the free text of
 * custom exercises are personal; exercises the program does not use are left out. Names stay: they are the program.
 */
export function stripProgram({ v, name, kind, days, exercises }: SharedProgram, keepTechnique = false): SharedProgram {
  const used = new Set(days.flatMap((day) => day.items.map((item) => item.exerciseId)));
  const none = { he: [], en: [] };
  return {
    v, name, kind,
    days: days.map((day) => ({
      id: day.id, name: day.name,
      items: day.items.map(({ id, exerciseId, sets, repMin, repMax, rir, restSec, warmup }) => ({ id, exerciseId, machineId: null, sets, repMin, repMax, rir, restSec, warmup, note: '' })),
    })),
    exercises: Object.fromEntries(Object.entries(exercises).filter(([id]) => used.has(id)).map(([id, e]) => [id, {
      name: e.name, aliases: keepTechnique ? e.aliases : [], pattern: e.pattern, compound: e.compound, unilateral: e.unilateral,
      equipment: e.equipment, primary: e.primary, secondary: e.secondary, stresses: e.stresses, stability: e.stability, load: e.load, increment: e.increment,
      cues: keepTechnique ? e.cues : none, mistakes: keepTechnique ? e.mistakes : none, alternatives: e.alternatives,
    }])),
  };
}

export const shares = new Hono<AppEnv>()
  .get('/', requireUser, async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT code, data ->> '$.name' AS name, created_at AS createdAt FROM shares WHERE user_id = ?1 ORDER BY created_at DESC",
    ).bind(c.get('user').id).all();
    return c.json({ shares: results });
  })
  .post('/', requireUser, async (c) => {
    const parsed = SharedProgram.safeParse(await readJson(c, MAX_SHARE_BYTES));
    if (!parsed.success) throw new ApiError(400, 'bad_request', 'Not a valid program.');
    const code = randomCode(12);
    const result = await c.env.DB.prepare(
      `INSERT INTO shares (code, user_id, data, created_at)
       SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM shares WHERE user_id = ?2) < ${MAX_SHARES}`,
    ).bind(code, c.get('user').id, JSON.stringify(stripProgram(parsed.data)), Date.now()).run();
    if (!result.meta.changes) throw new ApiError(409, 'too_many', 'Too many shared programs. Delete one first.');
    return c.json({ code }, 201);
  })
  .delete('/:code', requireUser, async (c) => {
    const result = await c.env.DB.prepare('DELETE FROM shares WHERE code = ?1 AND user_id = ?2').bind(codeParam(c.req.param('code')), c.get('user').id).run();
    if (!result.meta.changes) throw notFound();
    return c.json({ ok: true });
  })
  .get('/:code', async (c) => {
    const row = await c.env.DB.prepare('SELECT s.data, u.name FROM shares s JOIN users u ON u.id = s.user_id WHERE s.code = ?1 AND u.disabled = 0')
      .bind(codeParam(c.req.param('code'))).first<{ data: string; name: string }>();
    if (!row) throw notFound();
    return c.json({ program: JSON.parse(row.data) as SharedProgram, from: row.name });
  });
