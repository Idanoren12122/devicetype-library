import { describe, expect, it } from 'vitest';
import type { Change } from '../../src/shared/model';
import { change, hlc, member, water } from './client';

const strip = (c: Change[]) => c.map(({ id, type, hlc: h, deleted, data }) => ({ id, type, hlc: h, deleted, data }));

describe('sync', () => {
  it('round-trips between two devices without echoing own writes', async () => {
    const user = await member();
    const records = [water(250), water(500)];
    const pushed = await user.sync(records);
    expect(pushed).toEqual({ cursor: 2, changes: [], more: false, rejected: [] });
    const other = await user.sync([], 0);
    expect(strip(other.changes)).toEqual(records);
    expect((await user.sync([], other.cursor)).changes).toEqual([]);
  });

  it('is idempotent when a push is repeated', async () => {
    const user = await member();
    const record = water(250);
    await user.sync([record]);
    const again = await user.sync([record]);
    expect(again.changes).toEqual([]);
    expect(again.rejected).toEqual([]);
    expect((await user.sync([], 0)).changes).toHaveLength(1);
  });

  it('keeps the last writer in either arrival order and lets the loser converge', async () => {
    const user = await member();
    const older = water(100, { hlc: hlc(Date.now() - 5000) });
    const newer = { ...older, hlc: hlc(), data: { date: '2026-01-02', ml: 200, at: 1 } };

    await user.sync([older]);
    await user.sync([newer]);
    expect(strip((await user.sync([], 0)).changes)).toEqual([newer]);

    // The stale write changes nothing, and its author gets the winner although its cursor is already past it.
    const stale = await user.sync([older], (await user.sync([])).cursor);
    expect(strip(stale.changes)).toEqual([newer]);
    expect(stale.rejected).toEqual([]);
    expect(strip((await user.sync([], 0)).changes)).toEqual([newer]);
  });

  it('settles several versions of one record inside one push', async () => {
    const user = await member();
    const first = water(1, { hlc: hlc(Date.now() - 3000) });
    const last = { ...first, hlc: hlc(), data: { date: '2026-01-02', ml: 3, at: 1 } };
    const middle = { ...first, hlc: hlc(Date.now() - 1000), data: { date: '2026-01-02', ml: 2, at: 1 } };
    await user.sync([first, last, middle]);
    expect(strip((await user.sync([], 0)).changes)).toEqual([last]);
  });

  it('propagates tombstones, which can themselves be outdated', async () => {
    const user = await member();
    const record = water(100, { hlc: hlc(Date.now() - 5000) });
    await user.sync([record]);
    const grave = { ...record, hlc: hlc(Date.now() - 1000), deleted: true, data: null };
    await user.sync([grave]);
    expect(strip((await user.sync([], 0)).changes)).toEqual([grave]);
    const revived = { ...record, hlc: hlc() };
    await user.sync([revived]);
    await user.sync([grave]);
    expect(strip((await user.sync([], 0)).changes)).toEqual([revived]);
  });

  it('rejects bad changes one by one and keeps the good ones', async () => {
    const user = await member();
    const good = water(100);
    const stored = water(5);
    await user.sync([stored]);
    const big = change('message', { conversationId: 'c', at: 1, role: 'user', text: '', raw: 'x'.repeat(100_000), via: 'ai', chips: [] });
    const huge = { ...big, id: 'huge', data: { ...(big.data as object), raw: 'x'.repeat(270_000) } };
    const wide = change('exerciseNote', { exerciseId: 'e', machineId: null, text: 'ok', at: 1 }, { id: 'extra' });
    const result = await user.sync([
      water(100, { id: 'skew', hlc: hlc(Date.now() + 6 * 60_000) }),
      water(-5, { id: 'schema' }),
      { ...water(1), id: 'type', type: 'nope' as 'water' },
      { ...water(1), id: 'hlc', hlc: 'yesterday' },
      water(1, { id: 'profile' }),
      change('sleep', { date: '2026-01-02', bedAt: null, wakeAt: null, minutes: 400, quality: 3 }, { id: stored.id }),
      null as unknown as Change,
      huge, big, good, { ...wide, data: { ...(wide.data as object), injected: 'dropped' } },
    ]);
    expect(Object.fromEntries(result.rejected.map((r) => [r.id, r.code]))).toEqual({
      skew: 'clock_skew', schema: 'invalid', type: 'invalid', hlc: 'invalid', profile: 'bad_id', '': 'invalid', huge: 'too_large', [stored.id]: 'type_mismatch',
    });
    const all = (await user.sync([], 0)).changes;
    expect(all.map((c) => c.id).sort()).toEqual([stored.id, good.id, big.id, 'extra'].sort());
    expect(all.find((c) => c.id === 'extra')!.data).toEqual(wide.data);
  });

  it('pages a large history by row count and by size', async () => {
    const user = await member();
    const many = Array.from({ length: 1200 }, (_, i) => water(i + 1));
    for (let i = 0; i < many.length; i += 500) await user.sync(many.slice(i, i + 500));
    const seen: Change[] = [];
    user.cursor = 0;
    const pages: number[] = [];
    for (let more = true; more; ) {
      const page = await user.sync();
      seen.push(...page.changes);
      pages.push(page.changes.length);
      more = page.more;
    }
    expect(pages).toEqual([500, 500, 200]);
    expect(seen.map((c) => c.id)).toEqual(many.map((c) => c.id));

    const heavy = await member();
    const message = (id: string) => change('message', { conversationId: 'c', at: 1, role: 'user', text: '', raw: 'א'.repeat(120_000), via: 'ai', chips: [] }, { id });
    await heavy.sync(Array.from({ length: 6 }, (_, i) => message(`m${i}`)));
    const first = await heavy.sync([], 0);
    expect(first.more).toBe(true);
    expect(first.changes.length).toBeLessThan(6);
    const rest = await heavy.sync([], first.cursor);
    expect([...first.changes, ...rest.changes].map((c) => c.id)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);
    expect(rest.more).toBe(false);
  });

  it('never skips a record when devices push at the same time', async () => {
    const user = await member();
    const batches = Array.from({ length: 8 }, () => Array.from({ length: 25 }, () => water(1)));
    const replies = await Promise.all(batches.map((batch) => user.sync(batch, 0)));
    // Every device, pulling on from the cursor it was given, ends up with all 200 records.
    for (const [i, reply] of replies.entries()) {
      const later = await user.sync([], reply.cursor);
      const ids = new Set([...batches[i]!, ...reply.changes, ...later.changes].map((c) => c.id));
      expect(ids.size).toBe(200);
    }
  });

  it('enforces the storage limit per account but always accepts deletions', async () => {
    const user = await member();
    const note = (id: string) => change('message', { conversationId: 'c', at: 1, role: 'user', text: '', raw: 'x'.repeat(250_000), via: 'ai', chips: [] }, { id });
    const result = await user.sync(Array.from({ length: 13 }, (_, i) => note(`m${i}`)));
    expect(result.rejected).toEqual([{ id: 'm11', code: 'quota' }, { id: 'm12', code: 'quota' }]);
    expect((await user.sync([note('late')])).rejected).toEqual([{ id: 'late', code: 'quota' }]);
    expect((await user.sync(Array.from({ length: 11 }, (_, i) => ({ ...note(`m${i}`), deleted: true, data: null })))).rejected).toEqual([]);
    expect((await user.sync([note('late')])).rejected).toEqual([]);
  });

  it('starts over when the cursor is ahead of the server', async () => {
    const user = await member();
    await user.sync([water(1)]);
    expect((await user.sync([], 999)).changes).toHaveLength(1);
  });
});

describe('isolation', () => {
  it('keeps two accounts apart even when they use the same ids', async () => {
    const [a, b] = [await member(), await member()];
    const mine = water(111, { id: 'same-id' });
    await a.sync([mine]);

    expect((await b.sync([], 0)).changes).toEqual([]);
    const theirs = water(222, { id: 'same-id', hlc: hlc(Date.now() + 60_000, 'bbbbbbbb') });
    expect(await b.sync([theirs])).toMatchObject({ changes: [], rejected: [] });
    expect(strip((await a.sync([], 0)).changes)).toEqual([mine]);

    await b.sync([{ ...theirs, hlc: hlc(Date.now() + 120_000, 'bbbbbbbb'), deleted: true, data: null }]);
    expect(strip((await a.sync([], 0)).changes)).toEqual([mine]);

    // A user id in the input is ignored: the session decides.
    const reply = await b.post('/sync', { cursor: 0, changes: [], userId: a.id, user_id: a.id });
    expect(reply.body.changes.map((c: Change) => c.hlc.slice(-8))).toEqual(['bbbbbbbb']);
    expect(JSON.stringify((await b.get(`/account/export?userId=${a.id}`)).body)).not.toContain(a.id);
  });
});
