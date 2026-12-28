import { Hono } from 'hono';
import { z } from 'zod';
import { Key, clearCookie, confirmKey, requireUser } from './auth';
import type { AppEnv } from './env';
import { alarmOf } from './push';
import { parseBody } from './util';

const EXPORT_PAGE = 500;

export const account = new Hono<AppEnv>()
  /** Everything the server holds on the user, streamed so a long history does not have to fit in memory. */
  .get('/export', requireUser, async (c) => {
    const { DB } = c.env;
    const user = c.get('user');
    const [sessions, invites, shares, push, ai] = await DB.batch([
      DB.prepare('SELECT created_at AS createdAt, expires_at AS expiresAt FROM sessions WHERE user_id = ?1').bind(user.id),
      DB.prepare('SELECT code, uses, max_uses AS maxUses, created_at AS createdAt, expires_at AS expiresAt FROM invites WHERE user_id = ?1').bind(user.id),
      DB.prepare('SELECT code, data, created_at AS createdAt FROM shares WHERE user_id = ?1').bind(user.id),
      DB.prepare('SELECT endpoint, created_at AS createdAt FROM push_subscriptions WHERE user_id = ?1').bind(user.id),
      DB.prepare('SELECT day, turns, calls, scans, micros FROM ai_usage WHERE user_id = ?1').bind(user.id),
    ]);
    const head = {
      format: 'meitar-export', v: 1, exportedAt: Date.now(),
      account: { id: user.id, username: user.username, name: user.name, role: user.role, createdAt: user.createdAt },
      sessions: sessions!.results,
      invites: invites!.results,
      shares: (shares!.results as { code: string; data: string; createdAt: number }[]).map((s) => ({ ...s, data: JSON.parse(s.data) as unknown })),
      push: { subscriptions: push!.results, schedule: await alarmOf(c.env, user.id).read() },
      aiUsage: ai!.results,
    };

    const encoder = new TextEncoder();
    let after = 0;
    let first = true;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(`${JSON.stringify(head).slice(0, -1)},"records":[`));
      },
      async pull(controller) {
        const { results } = await DB.prepare('SELECT id, type, hlc, deleted, data, replaced, seq FROM records WHERE user_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3')
          .bind(user.id, after, EXPORT_PAGE).all<{ id: string; type: string; hlc: string; deleted: number; data: string | null; replaced: string | null; seq: number }>();
        const text = results
          .map((r) => `{"id":${JSON.stringify(r.id)},"type":"${r.type}","hlc":"${r.hlc}","deleted":${r.deleted ? 'true' : 'false'},"data":${r.data ?? 'null'}${r.replaced ? `,"replaced":${r.replaced}` : ''}}`)
          .join(',');
        if (text) controller.enqueue(encoder.encode((first ? '' : ',') + text));
        first = false;
        after = results.at(-1)?.seq ?? after;
        if (results.length < EXPORT_PAGE) {
          controller.enqueue(encoder.encode(']}'));
          controller.close();
        }
      },
    });
    return c.body(stream, 200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="meitar-export.json"' });
  })

  .delete('/', requireUser, async (c) => {
    const { key } = await parseBody(c, z.object({ key: Key }));
    await confirmKey(c, key);
    const { DB } = c.env;
    const { id } = c.get('user');
    await alarmOf(c.env, id).purge();
    // Explicit rather than relying on ON DELETE CASCADE, so the list is reviewable.
    await DB.batch([
      ...['records', 'sessions', 'invites', 'shares', 'push_subscriptions', 'ai_usage']
        .map((table) => DB.prepare(`DELETE FROM ${table} WHERE user_id = ?1`).bind(id)),
      ...['foods_user', 'research_user', 'ai_user'].map((bucket) => DB.prepare('DELETE FROM rate_limits WHERE k = ?1').bind(`${bucket}|${id}`)),
      DB.prepare('UPDATE audit SET admin_id = NULL WHERE admin_id = ?1').bind(id),
      DB.prepare('UPDATE audit SET target_id = NULL WHERE target_id = ?1').bind(id),
      DB.prepare('DELETE FROM users WHERE id = ?1').bind(id),
    ]);
    clearCookie(c);
    return c.json({ ok: true });
  });
