import { beforeEach, describe, expect, it } from 'vitest';
import type { Gym, Program } from '../../src/shared/model';
import { all, applyRemote, applySync, db, get, listConflicts, openDb, put, type Rec, remove, resolveConflict, restamp, sameContent, setKv } from '../../src/app/lib/db';
import { inQuiet } from '../../src/app/lib/quiet';

const gym = (name: string): Gym => ({ name, equipment: ['machine'] });
const later = (ms = 60_000, dev = 'bbbbbbbb') => `${String(Date.now() + ms).padStart(13, '0')}-0000-${dev}`;
const remote = (id: string, name: string, hlc = later(), extra = {}) => ({ id, type: 'gym' as const, hlc, deleted: false, data: gym(name), ...extra });
const row = async (id: string) => (await db().rec.get(id)) as Rec;
let n = 0;
beforeEach(async () => { await openDb(`t${++n}`); });

describe('base version', () => {
  it('is null for a new record, the synced version for an edit, and survives further edits', async () => {
    await put('gym', 'g', gym('A')); expect((await row('g')).base).toBeNull();
    await put('gym', 'g', gym('A2')); expect((await row('g')).base).toBeNull();
    const h = later(); await applyRemote([remote('g', 'B', h)]); expect(await row('g')).toMatchObject({ dirty: 0, base: h });
    await put('gym', 'g', gym('C')); await put('gym', 'g', gym('D')); expect(await row('g')).toMatchObject({ dirty: 1, base: h });
    await remove('gym', 'g'); expect(await row('g')).toMatchObject({ deleted: 1, dirty: 1, base: h });
  });
  it('is unknown, not null, for unsynced rows written before it existed, and known for synced ones', async () => {
    const hlc = '1700000000000-0000-aaaaaaaa'; const old = { type: 'gym' as const, data: gym('x'), hlc, deleted: 0 as const, a: '', b: '' };
    await db().rec.bulkPut([{ ...old, id: 'd', dirty: 1 }, { ...old, id: 'c', dirty: 0 }]); await put('gym', 'd', gym('y')); await put('gym', 'c', gym('y'));
    expect((await row('d')).base).toBeUndefined(); expect((await row('c')).base).toBe(hlc);
  });
  it('moves to the pushed version when the record was edited again during the push', async () => {
    await put('gym', 'g', gym('A')); const sent = await row('g'); await put('gym', 'g', gym('B'));
    await applySync(db(), [sent], { cursor: 1, changes: [] }, new Set(), []);
    expect(await row('g')).toMatchObject({ dirty: 1, base: sent.hlc, data: { name: 'B' } });
  });
});

describe('conflicts', () => {
  it('keeps the unsynced local version that a newer remote one replaced, and can bring it back', async () => {
    await put('gym', 'g', gym('mine')); await applyRemote([remote('g', 'theirs', later(5))]);
    expect((await get('gym', 'g'))?.name).toBe('theirs'); const [c] = await listConflicts();
    expect(c).toMatchObject({ conflict: { from: 'here', data: { name: 'mine' } }, current: { data: { name: 'theirs' } } });
    await resolveConflict(c!.conflict, 'other');
    expect((await get('gym', 'g'))?.name).toBe('mine'); expect((await row('g')).dirty).toBe(1); expect(await listConflicts()).toEqual([]);
  });
  it('keeping the current version writes nothing', async () => {
    await put('gym', 'g', gym('mine')); await applyRemote([remote('g', 'theirs')]); await resolveConflict((await listConflicts())[0]!.conflict, 'current');
    expect(await row('g')).toMatchObject({ dirty: 0, data: { name: 'theirs' } }); expect(await listConflicts()).toEqual([]);
  });
  it('identical content, a clean local copy, or an edit the other device had already seen is not a conflict', async () => {
    await put('gym', 'same', gym('x')); await put('gym', 'seen', gym('x')); await applyRemote([remote('clean', 'x', later(1))]);
    await applyRemote([remote('same', 'x'), remote('seen', 'y', later(), { base: (await row('seen')).hlc }), remote('clean', 'y')]);
    expect(await listConflicts()).toEqual([]); expect((await get('gym', 'seen'))?.name).toBe('y');
  });
  it('ignores types that mean nothing to a person and fields that change by themselves', async () => {
    await put('water', 'w', { date: '2026-01-01', ml: 200, at: 1 }); await applyRemote([{ id: 'w', type: 'water', hlc: later(), deleted: false, data: { date: '2026-01-01', ml: 300, at: 1 } }]); expect(await listConflicts()).toEqual([]);
    const p: Program = { name: 'P', kind: 'custom', active: true, days: [{ id: 'd', name: 'A', items: [] }], revision: 1, origin: 'manual', rationale: [], createdAt: 1, source: null };
    expect(sameContent('program', { deleted: 0, data: p }, { deleted: 0, data: { ...p, active: false, revision: 9 } })).toBe(true); expect(sameContent('program', { deleted: 0, data: p }, { deleted: 0, data: { ...p, name: 'Q' } })).toBe(false);
  });
  it('an edit against a deletion is a conflict; restoring brings the record back', async () => {
    await put('gym', 'g', gym('mine')); await applyRemote([{ id: 'g', type: 'gym', hlc: later(5), deleted: true, data: null }]); expect(await get('gym', 'g')).toBeUndefined();
    await resolveConflict((await listConflicts())[0]!.conflict, 'other'); expect((await get('gym', 'g'))?.name).toBe('mine');
  });
  it('records the version the server says this push replaced, but never an own earlier write', async () => {
    await put('gym', 'g', gym('mine')); const sent = await row('g'); const device = sent.hlc.slice(-8);
    await applySync(db(), [sent], { cursor: 2, changes: [], conflicts: [remote('g', 'old', later(-60_000, device))] }, new Set(), []); expect(await listConflicts()).toEqual([]);
    await applySync(db(), [sent], { cursor: 2, changes: [], conflicts: [remote('g', 'theirs', later(-60_000))] }, new Set(), []);
    expect(await listConflicts()).toMatchObject([{ conflict: { from: 'other', data: { name: 'theirs' } }, current: { data: { name: 'mine' } } }]);
  });
  it('settles itself when the record is edited to match', async () => {
    await put('gym', 'g', gym('mine')); await applyRemote([remote('g', 'theirs', later(5))]); await put('gym', 'g', gym('mine')); expect(await listConflicts()).toEqual([]);
  });
});

it('a refused record leaves the queue and is remembered', async () => {
  await put('gym', 'g', gym('A')); const sent = await row('g'); await applySync(db(), [sent], { cursor: 1, changes: [] }, new Set(), [{ id: 'g', code: 'invalid' }]);
  expect((await row('g')).dirty).toBe(0); expect((await db().kv.get('rejected'))?.v).toEqual([{ id: 'g', code: 'invalid' }]); expect((await get('gym', 'g'))?.name).toBe('A');
});
it('re-stamping a fast clock keeps order and base', async () => {
  await put('gym', 'a', gym('A')); await put('gym', 'b', gym('B')); await restamp(1_600_000_000_000);
  const [a, b] = [await row('a'), await row('b')]; expect(a.hlc < b.hlc).toBe(true); expect(a.hlc.startsWith('1600000000000')).toBe(true); expect(a.base).toBeNull();
});
it('accounts never share a database', async () => {
  await openDb('acc-a'); await put('gym', 'g', gym('A')); await setKv('wakeups', [1]); await db().photos.put({ id: 'p', date: '2026-01-01', pose: 'front', blob: new Blob(['x']) });
  await openDb('acc-b'); expect(await all('gym')).toEqual([]); expect(await db().photos.count()).toBe(0); expect(await db().kv.count()).toBe(0);
  await openDb('acc-a'); expect(await all('gym')).toHaveLength(1);
});
it('quiet hours cross midnight and exclude their end', () => {
  const at = (h: number, m = 0) => new Date(2026, 0, 5, h, m).getTime(); const q = { on: true, from: '22:30', to: '07:00' };
  expect([at(22, 29), at(22, 30), at(3), at(6, 59), at(7)].map((x) => inQuiet(x, q))).toEqual([false, true, true, true, false]);
  expect(inQuiet(at(3), { ...q, on: false })).toBe(false); expect(inQuiet(at(13), { on: true, from: '12:00', to: '14:00' })).toBe(true); expect(inQuiet(at(3), { on: true, from: '08:00', to: '08:00' })).toBe(false);
});

describe('who hears about a write', () => {
  it('a listener is told only after the outermost transaction is saved', async () => {
    const { db, onWrite, openDb, put, get } = await import('../../src/app/lib/db'); await openDb(`t-${crypto.randomUUID()}`); const d = db(); let inside = true; const heard: boolean[] = []; const off = onWrite(() => heard.push(inside)); const water = { date: '2026-01-01', ml: 250, at: 1 };
    await d.transaction('rw', d.rec, d.kv, async () => { await d.transaction('rw', d.rec, d.kv, async () => { await put('water', 'w1', water); }); await put('water', 'w2', water); await get('water', 'w1'); inside = false; });
    await new Promise((ok) => { setTimeout(ok, 20); }); off(); expect(heard.length).toBeGreaterThan(0); expect(heard).not.toContain(true); expect(await get('water', 'w2')).toBeTruthy();
  });
});
