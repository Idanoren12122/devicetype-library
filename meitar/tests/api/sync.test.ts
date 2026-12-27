import { describe, expect, it } from 'vitest';
import type { Change } from '../../src/shared/model';
import { change, hlc, member, water } from './client';

const strip = (c: Change[]) => c.map(({ id, type, hlc: h, deleted, data }) => ({ id, type, hlc: h, deleted, data }));

describe('sync', () => {
  it('round-trips between two devices without echoing own writes', async () => {
    const user = await member();
    const records = [water(250), water(500)];
    const pushed = await user.sync(records);
    expect(pushed).toEqual({ cursor: 2, changes: [], more: false, conflicts: [], rejected: [] });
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

describe('conflicts', () => {
  const ago = (ms: number, device: string) => hlc(Date.now() - ms, device);
  const cup = (id: string, ml: number, h: string, base?: string | null) => water(ml, { id, hlc: h, ...(base === undefined ? {} : { base }) });

  it('hands back the version an unaware edit replaced, again when the reply was lost, and only then', async () => {
    const user = await member();
    const v0 = cup('x', 100, ago(9000, 'aaaaaaaa'), null);
    expect((await user.sync([v0])).conflicts).toEqual([]);
    const phone = cup('x', 200, ago(8000, 'aaaaaaaa'), v0.hlc);
    expect((await user.sync([phone])).conflicts).toEqual([]);

    const laptop = cup('x', 300, ago(7000, 'bbbbbbbb'), v0.hlc);
    expect((await user.sync([laptop])).conflicts).toEqual([phone]);
    expect((await user.sync([laptop])).conflicts).toEqual([phone]); // the first reply never arrived

    // Edited again before any reply arrived: the laptop's own version is no conflict, the phone's still is.
    const again = cup('x', 310, ago(6000, 'bbbbbbbb'), v0.hlc);
    expect((await user.sync([again])).conflicts).toEqual([phone]);

    // An edit that knows the current version settles it, also for later retries.
    const informed = cup('x', 320, ago(5000, 'aaaaaaaa'), again.hlc);
    expect((await user.sync([informed])).conflicts).toEqual([]);
    expect((await user.sync([informed])).conflicts).toEqual([]);
    expect((await user.sync([], 0)).changes).toEqual([informed]); // with its base
  });

  it('does not mistake a retry or an own newer edit for a conflict', async () => {
    const user = await member();
    const v1 = cup('x', 100, ago(9000, 'aaaaaaaa'), null);
    for (let i = 0; i < 2; i++) expect(await user.sync([v1])).toMatchObject({ conflicts: [], rejected: [] });
    // The reply to v1 was lost, so the next edit still names the older base.
    const v2 = cup('x', 150, ago(8000, 'aaaaaaaa'), null);
    for (let i = 0; i < 2; i++) expect((await user.sync([v2])).conflicts).toEqual([]);
  });

  it('needs a base and a real difference; null is a base', async () => {
    const user = await member();
    await user.sync(['silent', 'equal', 'new', 'grave'].map((id) => cup(id, 100, ago(9000, 'aaaaaaaa'), null)));
    const reply = await user.sync([
      cup('silent', 200, ago(8000, 'bbbbbbbb')),
      cup('equal', 100, ago(8000, 'bbbbbbbb'), null),
      cup('new', 200, ago(8000, 'bbbbbbbb'), null),
      { ...cup('grave', 0, ago(8000, 'bbbbbbbb'), null), deleted: true, data: null },
    ]);
    expect(reply.conflicts.map((c) => [c.id, c.type, (c.data as { ml: number }).ml]).sort()).toEqual([['grave', 'water', 100], ['new', 'water', 100]]);
    const twice = await user.sync([{ ...cup('grave', 0, ago(7000, 'aaaaaaaa'), null), deleted: true, data: null }]);
    expect(twice.conflicts).toEqual([]);
    const revived = await user.sync([cup('grave', 5, ago(6000, 'bbbbbbbb'), null)]);
    expect(revived.conflicts).toMatchObject([{ id: 'grave', deleted: true, data: null, base: null }]);
    expect((await user.sync([], 0)).changes.find((c) => c.id === 'silent')).not.toHaveProperty('base');
  });

  it('answers a stale write with the winner and what the winner was based on', async () => {
    const user = await member();
    const mine = cup('x', 100, ago(9000, 'aaaaaaaa'), null);
    await user.sync([mine]);
    const winner = cup('x', 200, ago(5000, 'bbbbbbbb'), mine.hlc);
    await user.sync([winner]);
    const stale = await user.sync([cup('x', 300, ago(8000, 'cccccccc'), null)]);
    expect(stale.changes).toEqual([winner]);
    expect(stale.conflicts).toEqual([]);
  });

  it('exports an overwritten version and never shows it to another account', async () => {
    const [a, b] = [await member(), await member()];
    await a.sync([cup('x', 111, ago(9000, 'aaaaaaaa'), null)]);
    expect((await b.sync([cup('x', 222, ago(8000, 'bbbbbbbb'), null)])).conflicts).toEqual([]);
    await a.sync([cup('x', 333, ago(7000, 'cccccccc'), null)]);
    expect((await a.get('/account/export')).body.records[0].replaced.data.ml).toBe(111);
  });
});

describe('isolation', () => {
  it('refuses an app that holds the data of someone other than the signed-in person', async () => {
    const [a, b] = [await member(), await member()];
    const mixed = await b.raw('POST', '/sync', { cursor: 0, changes: [water(111, { id: 'from-a' })] }, { 'X-Meitar-Account': a.id });
    expect([mixed.status, (await mixed.json()).error.code]).toEqual([401, 'other_account']);
    expect((await b.sync([], 0)).changes).toEqual([]);
    expect((await b.raw('POST', '/sync', { cursor: 0, changes: [] }, { 'X-Meitar-Account': b.id })).status).toBe(200);
  });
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
