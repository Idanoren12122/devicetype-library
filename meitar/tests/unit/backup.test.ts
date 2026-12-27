import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, exportCsv, importBackup, previewBackup } from '../../src/app/lib/backup';
import { DEFAULT_PREFS, DEFAULT_PROFILE } from '../../src/app/lib/app';
import { all, db, get, openDb, patch, put, remove, write } from '../../src/app/lib/db';
import { ENTITY_TYPES, type EntityType, SCHEMAS } from '../../src/shared/model';
import { mkSession, mkSet } from './fixtures';

let n = 0; const fresh = () => openDb(`t${++n}`);
const strip = <T extends { id: string }>({ id: _, ...r }: T) => r;
const macros = { kcal: 200, protein: 10, carbs: 20, fat: 5, fiber: null, micros: { iron: 1.2, vitA: 30 } };
const item = { name: '=SUM(A1)', foodId: null, grams: 75, macros, source: 'user' as const, estimated: true, unit: 'g' as const, per100: macros, sourceId: 'x1', sourceVersion: '2025', amountSource: 'visual' as const, range: { low: 50, high: 100 }, fraction: 0.5, preparation: 'cooked' };
const l10n = { he: 'א', en: 'a' }; const T = Date.UTC(2026, 11, 20, 10);
const pItem = { id: 'i1', exerciseId: 'bench-press', machineId: null, sets: 2, repMin: 4, repMax: 6, rir: 0, restSec: null, warmup: null, note: '' };
const day = { id: 'd1', name: 'עליון|Upper', items: [pItem] };
/** One valid record of every entity type, so a new type without a fixture fails the test. */
const DATA: { [K in EntityType]: unknown } = {
  profile: { ...DEFAULT_PROFILE, name: 'Test', onboardedAt: T }, prefs: DEFAULT_PREFS,
  exercise: { name: l10n, aliases: [], pattern: 'fly', compound: false, unilateral: false, equipment: ['cable'], primary: ['chest'], secondary: [], stresses: [], stability: 3, load: 'total', increment: 2.5, cues: { he: [], en: [] }, mistakes: { he: [], en: [] }, alternatives: [] },
  gym: { name: 'G', equipment: ['cable'] }, machine: { exerciseId: 'bench-press', gymId: null, name: 'M, "one"', increment: 5, load: null, note: '' }, exerciseNote: { exerciseId: 'bench-press', machineId: null, text: 'hi', at: T },
  program: { name: 'P', kind: 'custom', active: true, days: [day], revision: 1, origin: 'manual', rationale: [], createdAt: T, source: null }, programRevision: { programId: 'program-1', revision: 1, name: 'P', kind: 'custom', days: [day], reason: '', actor: 'user', at: T }, template: { name: 'T', items: [pItem] },
  session: strip(mkSession('x', '2026-12-20', { name: 'עליון|Upper', items: [{ ...pItem, skipped: false, replacedFrom: null }] })), set: strip(mkSet({ sessionId: 'session-1', exerciseId: 'bench-press', machineId: 'machine-1', weight: 97.5, reps: 5, repsMax: 6, certainty: 'unverified', note: 'line1\nline2', restSec: 180, at: T })),
  body: { date: '2026-12-20', weightKg: 80.4, fatPct: 18, fatMethod: 'bia', girths: { waist: 85 } }, food: { name: 'F', brand: '', barcode: null, per100: macros, basis: 'g', density: null, preparation: null, servings: [], source: 'user', sourceId: null, sourceVersion: null, favorite: false, estimated: false, usedAt: null },
  meal: { date: '2026-12-20', at: T, slot: 'lunch', items: [item], note: '-1+2', scanId: null }, recipe: { name: 'R', kind: 'recipe', portions: 2, yieldG: null, items: [item], instructions: '', favorite: false },
  nutritionTarget: { from: '2026-12-01', macros: strip({ ...macros, id: '' }), waterMl: 2000, mode: 'manual', reason: l10n, goal: null, range: null, method: '', inputs: {}, reviewOn: null }, water: { date: '2026-12-20', ml: 300, at: T }, diaryDay: { date: '2026-12-20', complete: true, at: T },
  scan: { date: '2026-12-20', at: T, status: 'needs_review', kind: 'plate', model: 'm', reading: { a: [1, null] }, items: [item], corrections: [], mealId: null }, goalLog: { date: '2026-12-01', at: T, goals: ['strength'], bodyGoal: 'gain', note: '' },
  supplement: { name: 'S', dose: '', active: true }, supplementLog: { supplementId: 'supplement-1', date: '2026-12-20', at: T }, sleep: { date: '2026-12-20', bedAt: T - 8 * 36e5, wakeAt: T, minutes: 450, quality: 4, asleepKnown: true, inBedMinutes: 480, tz: 'Asia/Jerusalem' },
  recovery: { date: '2026-12-20', fatigue: 2, soreness: null, stress: 3, readiness: 4, motivation: null, soreMuscles: ['quads'], note: '@home' }, recommendation: { kind: 'volume', key: 'k', title: l10n, reason: l10n, data: [], sourceIds: [], certainty: 'low', alternatives: [], action: { type: 'none' }, status: 'open', createdAt: T, respondedAt: null, outcome: null, baseline: null },
  conversation: { title: 'c', createdAt: T, updatedAt: T }, message: { conversationId: 'conversation-1', at: T, role: 'user', text: 'x', raw: { b: 1 }, via: 'device', chips: [] },
};
const idOf = (t: EntityType) => (t === 'profile' || t === 'prefs' ? t : `${t}-1`);
const fill = () => write(ENTITY_TYPES.map((t) => ({ type: t, id: idOf(t), data: SCHEMAS[t].parse(DATA[t]) })) as never);
const dump = async () => (await db().rec.toArray()).filter((r) => !r.deleted).map((r) => ({ id: r.id, type: r.type, data: r.data, a: r.a, b: r.b })).sort((x, y) => (x.id < y.id ? -1 : 1));
const file = (o: object) => new Blob([JSON.stringify({ app: 'meitar', v: 1, exportedAt: Date.now(), records: [], photos: [], ...o })]);
const bytes = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];
beforeEach(fresh);

describe('backup and restore', () => {
  it('export → empty database → import gives back exactly the same records and photos', async () => {
    await fill(); await db().photos.put({ id: 'ph1', date: '2026-12-01', pose: 'front', blob: new Blob([new Uint8Array([0, 255, 1, 128, 7])], { type: 'image/jpeg' }) });
    const before = await dump(); expect(before).toHaveLength(ENTITY_TYPES.length); const b = await exportBackup();
    await fresh(); expect(await dump()).toEqual([]);
    expect(await importBackup(b, { profile: true })).toEqual({ added: ENTITY_TYPES.length + 1, updated: 0, skipped: 0, invalid: 0 });
    expect(await dump()).toEqual(before); const [p] = await db().photos.toArray(); expect({ ...p, blob: await bytes(p!.blob) }).toEqual({ id: 'ph1', date: '2026-12-01', pose: 'front', blob: [0, 255, 1, 128, 7] }); expect(p!.blob.type).toBe('image/jpeg');
    expect((await db().rec.toArray()).every((r) => r.dirty === 1)).toBe(true); // reaches the server later
  });
  it('importing twice changes nothing the second time', async () => {
    await fill(); const b = await exportBackup(); await fresh(); await importBackup(b, { profile: true }); const once = await dump();
    expect(await importBackup(b, { profile: true })).toEqual({ added: 0, updated: 0, skipped: ENTITY_TYPES.length, invalid: 0 }); expect(await dump()).toEqual(once);
  });
  it('an edit made after the backup survives, a deleted record returns', async () => {
    await fill(); const b = await exportBackup(); await new Promise((r) => setTimeout(r, 5)); await patch('set', 'set-1', { reps: 9 }); await remove('body', 'body-1');
    const r = await importBackup(b, { profile: false }); expect((await get('set', 'set-1'))!.reps).toBe(9); expect((await get('body', 'body-1'))!.weightKg).toBe(80.4); expect(r.added).toBe(1); expect(r.updated).toBe(0);
  });
  it('a newer backup updates an older local record', async () => {
    await fill(); const j = JSON.parse(await (await exportBackup()).text()); j.records.find((x: { id: string }) => x.id === 'set-1').data.reps = 8; j.exportedAt = Date.now() + 5; await new Promise((r) => setTimeout(r, 8));
    expect((await importBackup(new Blob([JSON.stringify(j)]), { profile: false })).updated).toBe(1); expect((await get('set', 'set-1'))!.reps).toBe(8);
  });
  it('profile and settings come only when asked, and then beat a fresh install', async () => {
    await fill(); const b = await exportBackup(); await fresh(); await put('profile', 'profile', { ...DEFAULT_PROFILE, name: 'New' });
    await importBackup(b, { profile: false }); expect((await get('profile', 'profile'))!.name).toBe('New'); expect(await get('prefs', 'prefs')).toBeUndefined();
    await importBackup(b, { profile: true }); expect((await get('profile', 'profile'))!.name).toBe('Test');
  });
  it('never leaves two active programs or two open workouts', async () => {
    const prog = SCHEMAS.program.parse(DATA.program); const ses = SCHEMAS.session.parse({ ...(DATA.session as object), status: 'active' });
    const b = file({ records: [{ id: 'p1', type: 'program', data: prog }, { id: 'p2', type: 'program', data: { ...prog, createdAt: T + 1 } }, { id: 's1', type: 'session', data: ses }] });
    await importBackup(b, { profile: false }); expect((await all('program')).filter((p) => p.active).map((p) => p.id)).toEqual(['p2']); expect((await get('session', 's1'))!.status).toBe('active');
    await fresh(); await put('program', 'mine', prog); await put('session', 'open', ses); await importBackup(b, { profile: false });
    expect((await all('program')).filter((p) => p.active).map((p) => p.id)).toEqual(['mine']); expect((await all('session')).filter((s) => s.status === 'active').map((s) => s.id)).toEqual(['open']); expect((await get('session', 's1'))!.endedAt).not.toBeNull();
  });
  it('rejects damaged records one by one and never writes them', async () => {
    const set = DATA.set as object;
    const b = file({ records: [{ id: 'ok', type: 'set', data: set }, { id: 'ok', type: 'set', data: set }, { id: 'neg', type: 'set', data: { ...set, reps: -1 } }, { id: 'x', type: 'constructor', data: {} }, { id: 'prefs', type: 'set', data: set }, { id: 'other', type: 'profile', data: DATA.profile }, null, 5], photos: [{ id: 'svg', date: '2026-01-01', pose: 'front', type: 'image/svg+xml', data: '' }, { id: 'bad', date: '2026-01-01', pose: 'front', type: 'image/png', data: '***' }] });
    const r = await importBackup(b, { profile: true }); expect(r).toEqual({ added: 1, updated: 0, skipped: 0, invalid: 9 }); expect((await dump()).map((x) => x.id)).toEqual(['ok']); expect(await db().photos.count()).toBe(0);
  });
  it('an id already used by another kind of record is refused', async () => { await put('gym', 'same', { name: 'G', equipment: [] }); expect((await importBackup(file({ records: [{ id: 'same', type: 'set', data: DATA.set }] }), { profile: false })).invalid).toBe(1); expect((await get('gym', 'same'))!.name).toBe('G'); });
  it.each([['not json', '{"app":"mei'], ['other app', '{"app":"x","records":[]}'], ['newer version', '{"app":"meitar","v":2,"records":[]}'], ['array', '[]'], ['null', 'null']])('%s is refused with a message', async (_, s) => { await expect(importBackup(new Blob([s]), { profile: true })).rejects.toThrow(/.{8,}/); });
  it('preview shows a small file as a table and writes nothing', async () => {
    const b = file({ title: 'My import', records: [{ id: 's', type: 'session', data: DATA.session }, { id: 'a', type: 'set', data: { ...(DATA.set as object), sessionId: 's', weight: null, certainty: 'unverified' } }, { id: 'bad', type: 'set', data: {} }] });
    const p = await previewBackup(b); expect(p).toMatchObject({ counts: { session: 1, set: 1 }, invalid: 1, hasProfile: false, photos: 0, alreadyHere: 0, title: 'My import' });
    expect(p.sessions).toEqual([{ id: 's', name: 'עליון', date: '2026-12-20', sets: [{ exercise: expect.any(String), weight: null, load: 'total', reps: '5–6', certainty: 'unverified', note: 'line1\nline2' }] }]); expect(await dump()).toEqual([]);
    await importBackup(b, { profile: false }); expect((await previewBackup(b)).alreadyHere).toBe(2);
  });
  it('a big file is counted, not listed', async () => { const s = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, type: 'session', data: DATA.session })); expect((await previewBackup(file({ records: s }))).sessions).toEqual([]); });
  it('5 years of training restores in reasonable time', async () => {
    const records = [...Array.from({ length: 800 }, (_, i) => ({ id: `s${i}`, type: 'session', data: DATA.session })), ...Array.from({ length: 20_000 }, (_, i) => ({ id: `x${i}`, type: 'set', data: { ...(DATA.set as object), sessionId: `s${i % 800}` } }))];
    const t0 = performance.now(); const r = await importBackup(file({ records }), { profile: false }); console.info(`restore of 20,800 records: ${Math.round(performance.now() - t0)} ms`); expect(r.added).toBe(20_800);
  }, 60_000);
});

/** Minimal RFC 4180 reader, to check the files the way a spreadsheet would. */
const parse = (s: string) => { const rows: string[][] = [[]]; let c = '', q = false; for (let i = 0; i < s.length; i++) { const ch = s[i]!; if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { rows.at(-1)!.push(c); c = ''; } else if (ch === '\r') { rows.at(-1)!.push(c); c = ''; rows.push([]); i++; } else c += ch; } return rows.slice(0, -1); };
describe('csv', () => {
  it('opens cleanly in a spreadsheet, keeps unknowns empty and runs no formulas', async () => {
    await fill(); const files = await exportCsv(); expect(files.map((f) => f.name.replace(/-\d.*/, ''))).toEqual(['meitar-sets', 'meitar-body', 'meitar-meals', 'meitar-sleep', 'meitar-recovery']);
    const t = Object.fromEntries(await Promise.all(files.map(async (f) => { const b = await bytes(f.blob); expect(b.slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]); const rows = parse(await f.blob.text()); expect(new Set(rows.map((r) => r.length)).size).toBe(1); return [f.name.split('-')[1], Object.fromEntries(rows[0]!.map((h, i) => [h.replace('\uFEFF', ''), rows[1]![i]]))]; })));
    expect(t.sets).toMatchObject({ machine: 'M, "one"', weight_kg: '97.5', reps: '5', reps_max: '6', certainty: 'unverified', note: 'line1\nline2', rir: '', workout: 'עליון' });
    expect(t.meals).toMatchObject({ food: "'=SUM(A1)", meal_note: "'-1+2", kcal: '200', fiber_g: '', iron_mg: '1.2', vitA_ug: '30', calcium_mg: '', source_id: 'x1', estimated: 'true' });
    expect(t.recovery!.note).toBe("'@home"); expect(t.body).toMatchObject({ waist_cm: '85', chest_cm: '' }); expect(t.sleep).toMatchObject({ minutes: '450', minutes_are: 'asleep', in_bed_minutes: '480' });
  });
});
describe('a private import file', () => {
  const file = () => new Blob([JSON.stringify({ app: 'meitar', v: 1, for: 'admin', exportedAt: T, records: [{ id: 'p1', type: 'program', data: DATA.program }], photos: [] })]);
  it('is refused for anyone but the admin account, and says so in the preview', async () => { await fresh(); expect(await previewBackup(file())).toMatchObject({ adminOnly: true, programs: [{ id: 'p1', name: 'P' }] }); await expect(importBackup(file(), { profile: false })).rejects.toThrow(/המנהל/); expect(await get('program', 'p1')).toBeUndefined(); });
  it('goes in once for the admin account', async () => { await fresh(); expect((await importBackup(file(), { profile: false, admin: true })).added).toBe(1); expect((await importBackup(file(), { profile: false, admin: true })).skipped).toBe(1); });
});
