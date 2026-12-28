import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Meal, MealItem } from '../../src/shared/model';
import { activeTarget, sum } from '../../src/shared/engine/nutrition';
import { painSignals } from '../../src/shared/engine/recovery';
import { editAmount, makeItem } from '../../src/shared/food/calc';
import { EXERCISES } from '../../src/shared/content/exercises';
import { buildTable, recentItems, refFromItem, searchLocal, searchOnline } from '../../src/app/lib/foods';
import { analyze, foodDays, frequency, wholeDays, withProtein } from '../../src/app/screens/progress/model';
import { carry } from '../../src/app/screens/progress/charts';
import { mkProfile, mkSession, mkSet } from './fixtures';

const P = { kcal: 200, protein: 10, carbs: 20, fat: 8, fiber: null };
const item = (o: Partial<MealItem> = {}): MealItem => ({ name: 'x', foodId: 'f1', grams: 100, macros: P, source: 'user', estimated: false, unit: 'g', per100: P, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 1, preparation: '', ...o });
const meal = (date: string, items: MealItem[], at = Date.parse(`${date}T10:00:00Z`)): Meal => ({ date, at, slot: 'lunch', items, note: '', scanId: null });
const T = '2026-12-27';

describe('what is an estimate stays marked', () => {
  it('a recipe built from estimates is still an estimate after its amount is weighed', () => expect(editAmount(item({ estimated: true, amountSource: 'household' }), { amount: 150 }).estimated).toBe(true));
  it('a table food judged by eye is exact once the amount is given', () => expect(editAmount(item({ source: 'moh', estimated: true, amountSource: 'visual' }), { amount: 150 }).estimated).toBe(false));
  it('logging a photographed dish again keeps the mark; a table food loses it', () => {
    expect(refFromItem(item({ source: 'ai', foodId: 'ai-i1', estimated: true, amountSource: 'visual' }))!.estimated).toBe(true);
    for (const amountSource of ['visual', 'unknown'] as const) expect(refFromItem(item({ source: 'moh', estimated: true, amountSource }))!.estimated).toBe(false);
  });
});

describe('recent foods', () => {
  it('two dishes from two photos are two foods, though both readings call theirs i1', () => {
    const l = recentItems([meal(T, [item({ name: 'שקשוקה', source: 'ai', foodId: 'ai-i1' })]), meal(T, [item({ name: 'קארי', source: 'ai', foodId: 'ai-i1' })])], 'lunch');
    expect(l.map((x) => x.item.name).sort()).toEqual(['קארי', 'שקשוקה']); expect(new Set(l.map((x) => refFromItem(x.item)!.id)).size).toBe(2);
  });
  it('a photographed dish with a very long name can be logged again, and a similar one stays apart', () => {
    const long = 'עוף בתנור עם תפוחי אדמה ובטטה ברוטב סילאן חרדל ושום לצד סלט ירקות קצוץ דק וטחינה גולמית '; const [a, b] = ['ראשון', 'שני'].map((x) => refFromItem(item({ name: long + x, source: 'ai', foodId: 'ai-i1' }))!); expect(a!.id).not.toBe(b!.id); expect(a!.id.length).toBeLessThanOrEqual(80);
  });
  it('a food without an id stays one recent after it is logged again', () => { const a = item({ foodId: null, name: 'Soup' }); const ref = refFromItem(a)!; expect(recentItems([meal(T, [a]), meal(T, [makeItem(ref, { amount: 80, from: 'user' })])], 'lunch')).toHaveLength(1); });
  it('half of 200 g comes back as 100 g with the same energy, and what was not eaten does not come back', () => {
    const half = item({ grams: 200, fraction: 0.5 }); const [r] = recentItems([meal(T, [half, item({ foodId: 'f2', fraction: 0, macros: sum([]) })])], 'lunch').map((x) => x.item);
    expect(r).toMatchObject({ grams: 100, fraction: 1, macros: { kcal: 200 } }); expect(recentItems([meal(T, [item({ fraction: 0 })])], 'lunch')).toEqual([]);
  });
});

describe('search', () => {
  const table = buildTable(JSON.parse(readFileSync('public/data/foods-il.json', 'utf8')), 'he'); const first = (q: string) => searchLocal(q, [], table, 1)[0]?.name;
  it('a Hebrew maqaf separates words like a space', () => expect(first('תפוח־אדמה')).toBe(first('תפוח אדמה')));
  it('one letter left out is still found', () => expect(first('שנצל')).toContain('שניצל'));
  it('an online search that never answers ends by itself', async () => {
    vi.stubGlobal('fetch', (_: string, o: RequestInit) => new Promise((_ok, no) => o.signal!.addEventListener('abort', () => no(new DOMException('x', 'AbortError')))));
    try { await expect(searchOnline('x', undefined, 20)).rejects.toBeTruthy(); } finally { vi.unstubAllGlobals(); }
  }, 2000);
});

describe('days and weeks', () => {
  it('today counts only once it is marked complete, and an open past day never does', () => {
    const l = ['2026-12-24', '2026-12-25', '2026-12-26', T].map((d) => meal(d, [item()])); const dates = (m: [string, boolean][]) => wholeDays(foodDays(l, new Map(m)), T).map((x) => x.date);
    expect(dates([['2026-12-25', false]])).toEqual(['2026-12-24', '2026-12-26']); expect(dates([[T, true]])).toContain(T);
  });
  it('a day with unknown protein is not a low-protein day', () => {
    const quick = item({ source: 'quick', foodId: null, grams: null, per100: null, estimated: true, macros: { kcal: 600, protein: 0, carbs: 0, fat: 0, fiber: null } });
    expect(withProtein(foodDays([meal('2026-12-25', [item(), quick]), meal('2026-12-26', [item()])], new Map())).map((x) => x.date)).toEqual(['2026-12-26']);
  });
  it('times a week counts only the weeks it divides by', () => {
    const lib = new Map(EXERCISES.map((e) => [e.id, e])); const ex = EXERCISES.find((e) => e.primary.includes('chest') && e.pattern !== 'mobility')!; const dates = ['2026-12-14', '2026-12-21', '2026-12-28', '2026-12-29'];
    const d = analyze(dates.map((_, i) => mkSet({ sessionId: `S${i}`, exerciseId: ex.id })), dates.map((x, i) => mkSession(`S${i}`, x)), [], (id) => lib.get(id), '2026-12-29');
    expect(frequency(d, (id) => lib.get(id), '2026-12-13', 2).get('chest')).toBe(1);
  });
  it('a target set before the visible period is drawn from its start', () => {
    const pts = [{ date: '2026-10-01', y: 2000 }, { date: '2026-11-01', y: 2200 }, { date: '2026-12-20', y: 2400 }];
    expect(carry(pts, '2026-12-01', T)).toEqual([{ date: '2026-12-01', y: 2200 }, pts[2]]); expect(carry(pts, '2026-12-20', T)).toEqual([pts[2]]); expect(carry(pts, '2026-09-01', '2026-10-05')).toEqual([pts[0]]);
  });
  it('pain twice on one local day is one day, though UTC sees two', () => {
    const tz = process.env.TZ; process.env.TZ = 'Asia/Jerusalem';
    try { const s = (h: number) => ({ exerciseId: 'e', pain: 6, painNote: '', at: new Date(2026, 11, 20, h).getTime() }); expect(painSignals([s(1), s(12)], new Date(2026, 11, 21).getTime())[0]!.times).toBe(1); } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  });
});

it('past the age limit no automatic target applies, but a professional’s does', () => {
  const t = (mode: 'auto' | 'professional') => ({ from: '2026-12-01', macros: { ...P, fiber: 30 }, waterMl: 2000, mode, reason: { he: '', en: '' }, goal: null, range: null, method: '', inputs: {}, reviewOn: null }) as never;
  const old = mkProfile({ birthDate: '1940-01-01' }); expect(activeTarget([t('auto')], old, T)).toBeNull(); expect(activeTarget([t('professional')], old, T)).not.toBeNull();
});
