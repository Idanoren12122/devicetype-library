import { type Lift, exerciseInsight, muscleInsight, programInsight, volumeInsight } from '../../src/shared/engine/learning';
import { current, fit, isPlateau, trend } from '../../src/shared/engine/analytics';
import { MUSCLE_NAMES } from '../../src/shared/content/muscles';
import { parseFood } from '../../src/shared/engine/parse';
/** One test per defect found by the independent review, so none can come back. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { daysSinceBest, plateauRecommendation } from '../../src/shared/engine/recommend';
import { lastTrained } from '../../src/shared/engine/analytics';
import { parse } from '../../src/shared/engine/parse';
import { adviseLoad } from '../../src/shared/engine/progression';
import { type Exposure, type SetRow, addDays, floorTo, pairSets, stepIn, toDate } from '../../src/shared/engine/util';
import { planWarmup } from '../../src/shared/engine/warmup';
import { EXERCISES } from '../../src/shared/content/exercises';
import type { Program, SetLog } from '../../src/shared/model';
import { all, byB, get, getKv, openDb, put, setKv } from '../../src/app/lib/db';
import { refreshInsights } from '../../src/app/lib/insights';
import { setLocale } from '../../src/app/lib/i18n';
import { type Active, activeSession, brief, finishWorkout, logSet, savePlan, startWorkout, swapExercise, updateItem } from '../../src/app/lib/training';
import { draftOf, reweigh, save } from '../../src/app/screens/nutrition/targets/inputs';
import { mkProfile } from './fixtures';

vi.stubGlobal('document', { documentElement: {} });
const byId = new Map(EXERCISES.map((e) => [e.id, e])); const TODAY = '2026-12-20'; const LB = 0.45359237;
const set = (o: Partial<SetRow>): SetRow => ({ id: Math.random().toString(36), sessionId: 's', itemId: 'i', exerciseId: 'x', machineId: null, kind: 'work', order: 1, weight: 100, load: 'total', reps: 6, repsMax: null, partials: 0, side: 'both', rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', restTargetSec: null, restSec: null, restMeasured: false, certainty: 'exact', note: '', at: 0, ...o });
const exp = (date: string, weight: number, reps: number[]): Exposure => ({ sessionId: date, date, at: Date.parse(date), sets: pairSets(reps.map((r, i) => set({ weight, reps: r, order: i + 1 }))) }) as Exposure;
const advise = (history: Exposure[], o = {}) => adviseLoad({ repMin: 4, repMax: 6, sets: 2, history, increment: 2.5, today: TODAY, ...o });

describe('load advice', () => {
  it('a break never raises a small load or suggests an empty bar', () => {
    expect(advise([exp('2026-10-01', 2, [6, 6])], { increment: 2.5 })).toMatchObject({ action: 'hold', weight: 2 });
    expect(advise([exp('2026-10-01', 0, [6, 6])], { bodyweight: true })).toMatchObject({ action: 'hold', weight: 0 });
    expect(advise([exp('2026-10-01', 100, [6, 6])])).toMatchObject({ action: 'decrease', weight: 90 });
  });
  it('twice below the range on bodyweight suggests an easier variation, not 2.5 kg', () => {
    const a = advise([exp('2026-12-18', 0, [3, 3]), exp('2026-12-15', 0, [2, 3])], { bodyweight: true }); expect(a).toMatchObject({ action: 'hold', weight: 0 }); expect(a.reason.en).toContain('easier variation');
  });
  it('an extra tired set does not cancel an earned increase', () => {
    expect(advise([exp('2026-12-18', 100, [7, 7, 3])])).toMatchObject({ action: 'increase', weight: 102.5 });
    expect(advise([exp('2026-12-18', 100, [7, 5, 7])])).toMatchObject({ action: 'hold' });
  });
  it('a large jump has one fixed target, and reaching it always earns the increase', () => {
    expect(advise([exp('2026-12-18', 10, [6, 6])])).toMatchObject({ action: 'hold', target: 6 }); expect(advise([exp('2026-12-18', 20, [7, 7])])).toMatchObject({ action: 'hold' }); expect(advise([exp('2026-12-18', 25, [7, 7])])).toMatchObject({ action: 'increase', weight: 27.5 });
    const at = (r: number) => advise([exp('2026-12-18', 10, [r, r])], { repMax: 7 }); const goals = [8, 9, 10, 11].map((r) => at(r).target); expect(new Set(goals).size).toBe(1);
    const goal = goals[0]!; expect(at(goal - 1).action).toBe('hold'); expect(at(goal)).toMatchObject({ action: 'increase', weight: 12.5 });
    for (let kg = 2.5; kg <= 200; kg += 2.5) expect(advise([exp('2026-12-18', kg, [13, 13])], { repMax: 7 }).action, `${kg}`).toBe('increase');
  });
});

describe('pounds', () => {
  const lbs = (kg: number) => Math.round((kg / LB) * 10) / 10;
  it('steps are the ones pound equipment has', () => {
    expect([0.5, 1, 1.25, 2, 2.5, 5, 10, 20].map((k) => lbs(stepIn(k, 'lb')))).toEqual([1, 2.5, 2.5, 5, 5, 10, 20, 40]); expect([3, 7.5].map((l) => lbs(stepIn(l * LB, 'lb')))).toEqual([3, 7.5]); expect(stepIn(2.5, 'kg')).toBe(2.5);
  });
  it('advice and warm-ups land on real loads', () => {
    const inc = stepIn(2.5, 'lb'); for (let l = 50; l <= 400; l += 5) { const kg = Math.round(l * LB * 1000) / 1000; expect(lbs(floorTo(kg, inc)), `${l}`).toBe(l); expect(lbs(advise([exp('2026-12-18', kg, [7, 7])], { increment: inc }).weight!)).toBe(l + 5); }
    const w = planWarmup({ workWeight: 185 * LB, exercise: byId.get('barbell-bench-press')!, repMax: 6, increment: inc, warmedDirect: new Set(), experience: 'intermediate', limitedAreas: new Set(), routine: null, bar: 45 * LB }).map((x) => lbs(x.weight!)); for (const x of w) expect(x % 5).toBe(0);
  });
});
it('a barbell warm-up is never lighter than the bar', () => {
  const w = planWarmup({ workWeight: 40, exercise: byId.get('barbell-bench-press')!, repMax: 6, increment: 2.5, warmedDirect: new Set(), experience: 'beginner', limitedAreas: new Set(), routine: null, bar: 20 }); expect(w[0]!.weight).toBe(20); expect(Math.min(...w.map((x) => x.weight!))).toBe(20); expect(new Set(w.map((x) => x.weight)).size).toBe(w.length);
});
it('stretching a muscle is not training it', () => {
  const m = EXERCISES.find((e) => e.pattern === 'mobility')!; expect(lastTrained([set({ exerciseId: m.id, at: 5 })], new Map(), (id) => byId.get(id))).toEqual({});
});
it('a plateau counts from the day the best was first reached', () => {
  const h = [0, 7, 14, 21, 28, 35, 42].map((d, i) => exp(addDays(TODAY, -d), 100, i <= 4 ? [5] : [i === 5 ? 4 : 3])); expect(daysSinceBest(h)).toBe(28);
  expect(plateauRecommendation({ ex: byId.get('barbell-bench-press')!, machineId: null, machineName: null, increment: 2.5, hist: [0, 7, 14, 21, 28].map((d) => exp(addDays(TODAY, -d), 100, [5])) }, [])!.title.en).toContain('28 days');
});

describe('what was written, not what was guessed', () => {
  const A = [{ id: 'pec-deck', names: ['פרפר'] }];
  it('two small numbers can be a load or reps, so both readings are kept', () => {
    expect(parse('פרפר 7 6', A)).toMatchObject({ weight: null, reps: [7, 6], maybe: { weight: 7, sets: [{ reps: 6 }] } }); expect(parse('פרפר 115 5 5', A)).toMatchObject({ weight: 115, reps: [5, 5] }); expect(parse('פרפר 115 5 5', A)).not.toHaveProperty('maybe'); expect(parse('פרפר 20 קילו 6', A)).toMatchObject({ weight: 20, reps: [6] });
  });
  it('water in halves and quarters', () => { for (const [s, ml] of [['שתיתי ליטר וחצי מים', 1500], ['שתיתי חצי כוס מים', 120], ['שתיתי 2 ליטר וחצי מים', 2500], ['שתיתי כוס וחצי מים', 360], ['שתיתי רבע ליטר מים', 250], ['drank half a glass of water', 120], ['drank a liter and a half of water', 1500], ['שתיתי חצי ליטר מים', 500], ['שתיתי 3 כוסות מים', 720], ['שתיתי ליטר מים', 1000]] as const) expect(parse(s, A), s).toEqual({ type: 'water', ml }); });
});

describe('on the device', () => {
  const ex = byId.get('leg-press')!; const it_ = (o = {}) => ({ id: 'it', exerciseId: 'leg-press', machineId: null, sets: 2, repMin: 4, repMax: 6, rir: 1, restSec: null, warmup: null, note: '', ...o });
  const program: Program = { name: 'P', kind: 'full_body', active: true, revision: 1, origin: 'manual', rationale: [], createdAt: 1, source: null, days: [{ id: 'A', name: 'A', items: [it_()] }] };
  let n = 0; beforeEach(async () => { setLocale('en', 'kg'); await openDb(`review${++n}`); await put('profile', 'profile', mkProfile()); });
  const past = async (id: string, daysAgo: number, weight: number, reps: number[], o: Partial<SetLog> = {}) => {
    const at = Date.now() - daysAgo * 86_400_000; await put('session', id, { name: 'A', date: toDate(at), startedAt: at, endedAt: at + 1, status: 'done', programId: null, programRevision: null, dayId: null, gymId: null, readiness: null, note: '', items: [] });
    for (const [i, r] of reps.entries()) { const { id: _, ...d } = set({ sessionId: id, exerciseId: 'leg-press', weight, reps: r, order: i + 1, at: at + i * 1000, ...o }); await put('set', `${id}-${i}`, d as SetLog); }
  };
  it('two quick taps on start open one workout', async () => { const from = { program: { ...program, id: 'P' }, day: program.days[0]! }; const ids = await Promise.all([startWorkout(from), startWorkout(from), startWorkout(from)]); expect(new Set(ids).size).toBe(1); expect(await all('session')).toHaveLength(1); });
  it('rest is recorded when right and left are logged one after the other', async () => {
    const id = await startWorkout({ name: 'x', items: [it_()] }); const s = (await get('session', id)) as Active; vi.useFakeTimers({ toFake: ['Date'] });
    try { const t0 = Date.now(); for (const [sec, side] of [[0, 'right'], [40, 'left'], [240, 'right'], [280, 'left'], [480, 'left'], [520, 'right']] as const) { vi.setSystemTime(t0 + sec * 1000); await logSet(s, s.items[0]!, ex, { weight: 50, reps: 5, side }); } } finally { vi.useRealTimers(); }
    const rows = (await byB('set', id)).sort((a, b) => a.order - b.order); expect(rows.map((r) => r.restSec)).toEqual([null, null, 180, null, 180, null]); expect(pairSets(rows as SetRow[]).map((p) => p.restSec)).toEqual([null, 180, 180]);
  });
  it('the briefing says which exercise and machine it is about', async () => { const id = await startWorkout({ name: 'x', items: [it_({ machineId: 'm1' })] }); const s = (await get('session', id)) as Active; expect(await brief(s, s.items[0]!, ex, mkProfile(), (x) => byId.get(x))).toMatchObject({ exerciseId: 'leg-press', machineId: 'm1' }); });
  it('the plan of an exercise belongs to its workout, exercise and machine, and ends with the workout', async () => {
    const id = await startWorkout({ name: 'x', items: [it_({ machineId: 'm1' })] }); const s = (await activeSession())!, i = s.items[0]!; const look = (o = {}) => brief(s, { ...i, ...o }, ex, mkProfile(), (x) => byId.get(x));
    const p = { session: id, item: i.id, exercise: i.exerciseId, machine: 'm1', kg: 80, steps: [{ weight: 40, reps: 8, pct: 0.5, restSec: 45 }], skip: false }; await setKv('plans', [{ ...p, session: 'gone', at: 1 }]); const undo = await savePlan(p);
    expect(await look()).toMatchObject({ plan: { kg: 80 }, warmup: p.steps, skipWarm: false }); expect(await look({ machineId: 'm2' })).toMatchObject({ plan: null, skipWarm: false }); expect(await look({ exerciseId: 'hack-squat' })).toMatchObject({ plan: null }); expect(await getKv('plans')).toHaveLength(1);
    const back = await savePlan({ ...p, skip: true }); expect((await look({ machineId: 'm2' })).skipWarm).toBe(true); await back(); expect(await look()).toMatchObject({ plan: { kg: 80 }, skipWarm: false }); await undo(); expect((await look()).plan).toBeNull();
    await savePlan(p); await logSet(s, i, ex, { weight: 80, reps: 5 }); await finishWorkout(id); expect(await getKv('plans')).toBeNull();
  });
  it('a load asked for waits through the warm-up, and is dropped with a chosen load, a swap or another machine', async () => {
    const id = await startWorkout({ name: 'x', items: [it_()] }); const s = (await activeSession())!, i = s.items[0]!; const ask = () => setKv('nextLoad', { session: id, item: i.id, kg: 90, at: 1 }); const next = () => getKv<{ kg: number } | null>('nextLoad'); const p = { session: id, item: i.id, exercise: i.exerciseId, machine: null, kg: 80, steps: [], skip: false };
    await ask(); await savePlan(p, true); await logSet(s, i, ex, { kind: 'warmup', weight: 40, reps: 8 }); expect((await next())?.kg).toBe(90); await savePlan(p); expect(await next()).toBeNull(); await ask(); await updateItem(id, i.id, { machineId: 'm2' }); expect(await next()).toBeNull(); await ask(); await logSet(s, i, ex, { weight: 90, reps: 5 }); expect(await next()).toBeNull();
  });
  it('a swapped exercise keeps its sets and stops waiting for more', async () => {
    const id = await startWorkout({ name: 'x', items: [it_({ sets: 3 })] }); const other = byId.get('hack-squat')!; const s = (await activeSession())!; await logSet(s, s.items[0]!, ex, { kind: 'warmup', weight: 40, reps: 8 }); await swapExercise(id, s.items[0]!.id, other, mkProfile());
    const one = (await activeSession())!; expect(one.items).toMatchObject([{ exerciseId: ex.id, skipped: true }, { exerciseId: other.id, sets: 3, skipped: false }]); await logSet(one, one.items[1]!, other, { weight: 60, reps: 8 }); await swapExercise(id, one.items[1]!.id, ex, mkProfile());
    expect((await activeSession())!.items).toMatchObject([{ skipped: true }, { exerciseId: other.id, sets: 1, skipped: false }, { exerciseId: ex.id, sets: 3 }]);
  });
  it('two devices that notice the same thing write one suggestion', async () => {
    const seen: string[][] = []; for (const d of ['one', 'two']) { await openDb(`review-${d}`); await put('profile', 'profile', mkProfile()); await put('program', 'P', program); await past('s1', 2, 100, [7, 7]); await refreshInsights(); await refreshInsights(); seen.push((await all('recommendation')).filter((r) => r.kind === 'load_increase').map((r) => r.id)); }
    expect(seen[0]).toHaveLength(1); expect(seen[1]).toEqual(seen[0]);
  });
  it('a custom exercise that was used is hidden, and its volume still counts', async () => {
    const { id: _, ...e } = ex; await put('exercise', 'mine', { ...e, hidden: true }); const lib = await (await import('../../src/app/lib/app')).loadLibrary(); expect(lib.find((x) => x.id === 'mine')).toMatchObject({ hidden: true });
  });
  it('a new weight is a new weigh-in: the old one stays', async () => {
    const day = addDays(toDate(Date.now()), -20); await put('body', 'old', { date: day, weightKg: 80, fatPct: null, fatMethod: null, girths: {} }); const was = { kg: 80, date: day }; const d = { ...draftOf(mkProfile(), was as never, false), ...reweigh(82, was, null) };
    await save(d, ['weight'], was as never, async () => {}, await all('body')); expect((await all('body')).map((b) => [b.date, b.weightKg]).sort()).toEqual([[day, 80], [toDate(Date.now()), 82]]); expect(reweigh(80, was, null)).toEqual(was); expect(reweigh(82, was, '2026-01-02').date).toBe('2026-01-02');
  });
});

describe('Hebrew food text', () => {
  const f = (x: string) => parseFood(x).map((i) => [i.name, i.grams ?? i.count, i.unit]);
  it.each([
    ['חצי פיתה וטחינה', [['פיתה', 0.5, null], ['טחינה', null, null]]],
    ['שתי ביצים וסלט', [['ביצים', 2, null], ['סלט', null, null]]],
    ['כוס אורז ושניצל', [['אורז', 1, 'כוס'], ['שניצל', null, null]]],
    ['כוס וחצי אורז', [['אורז', 1.5, 'כוס']]],
    ['פיתה וחצי עם חומוס', [['פיתה', 1.5, null], ['חומוס', null, null]]],
    ['200 גרם עוף וחצי אבוקדו', [['עוף', 200, null], ['אבוקדו', 0.5, null]]],
    ['אכלתי ביצה אחת, שלוש פרוסות לחם ו-2 כפות גבינה', [['ביצה', 1, null], ['לחם', 3, 'פרוסות'], ['גבינה', 2, 'כפות']]],
    ['גלידת וניל ווופל', [['גלידת וניל', null, null], ['וופל', null, null]]],
    ['שתי פרוסות וחצי לחם', [['לחם', 2.5, 'פרוסות']]], ['כוס ורבע חלב', [['חלב', 1.25, 'כוס']]], ['מנה ורבע פסטה', [['פסטה', 1.25, 'מנה']]],
    ['חמש עשרה שקדים', [['שקדים', 15, null]]], ['עשרים וחמש שקדים', [['שקדים', 25, null]]], ['שלוש מאות גרם אורז', [['אורז', 300, null]]], ['מאה וחמישים גרם חזה עוף', [['חזה עוף', 150, null]]],
    ['שלושה רבעי כוס אורז', [['אורז', 0.75, 'כוס']]], ['2 וואפל', [['וואפל', 2, null]]], ['סלט ויניגרט', [['סלט ויניגרט', null, null]]], ['100 גרם מלפפון ופלפל', [['מלפפון', 100, null], ['פלפל', null, null]]], ['פיתה ופלאפל', [['פיתה', null, null], ['פלאפל', null, null]]],
    ['שלושת רבעי כוס קוטג׳', [['קוטג׳', 0.75, 'כוס']]],
    ['half a pita and tahini', [['pita', 0.5, null], ['tahini', null, null]]],
  ])('%s', (x, y) => expect(f(x)).toEqual(y));
});

describe('what the log teaches', () => {
  const day0 = '2026-01-04'; const lift = (name: string, muscle: Lift['muscle'], ys: number[], gap = 7): Lift => { const pts = ys.map((y, i) => ({ date: addDays(day0, i * gap), y })); return { name: { he: name, en: name }, muscle, metric: 'e1rm', pts, tr: fit(pts, 'e1rm') }; };
  const up = [100, 102, 104, 106, 108, 110], flat = [100, 101, 100, 101, 100, 101];
  it('says nothing before there is enough to compare', () => { expect(exerciseInsight([lift('a', 'chest', up)]).ready).toBe(false); expect(muscleInsight([lift('a', 'chest', flat)], MUSCLE_NAMES).ready).toBe(false); expect(volumeInsight([lift('a', 'chest', up)], []).ready).toBe(false); expect(programInsight([lift('a', 'chest', up)], []).ready).toBe(false); });
  it('names what rises and what does not', () => { const r = exerciseInsight([lift('חתירה', 'lats', up), lift('סקוואט', 'quads', flat), lift('לחיצה', 'chest', up)]); expect(r.ready).toBe(true); expect(r.text.he).toMatch(/מתקדמים בשלושת החודשים האחרונים: (?:חתירה, לחיצה|לחיצה, חתירה)\. בלי עלייה ברורה: סקוואט/); });
  it('a muscle struggles only when every one of its exercises does', () => { expect(muscleInsight([lift('a', 'chest', flat), lift('b', 'chest', up)], MUSCLE_NAMES).text.he).toMatch(/לפחות תרגיל אחד עולה/); expect(muscleInsight([lift('a', 'chest', flat), lift('b', 'chest', flat)], MUSCLE_NAMES).text.en).toMatch(/none of the exercises is rising/); });
  it('volume is compared inside each exercise, so a fast lift cannot flatter its own set count', () => {
    // Two lifts: one always climbs fast on few sets, one slowly on many. Within each, sets never change, so nothing can be learned.
    const climb = (rate: number) => Array.from({ length: 56 }, (_, i) => 100 + i * rate); const lifts = [lift('fast', 'chest', climb(2)), lift('slow', 'quads', climb(0.2))]; const weeks = Array.from({ length: 58 }, (_, i) => ({ week: addDays(day0, i * 7), sets: { chest: 5, quads: 15 } }));
    const r = volumeInsight(lifts, weeks); expect(r.ready).toBe(false); expect(r.text.he).not.toMatch(/ההתקדמות הייתה/);
  });
  it('volume that really matters in the log is found', () => {
    let y = 100; const ys: number[] = [], weeks: { week: string; sets: { chest: number } }[] = []; for (let i = 0; i < 80; i++) { const many = Math.floor(i / 4) % 2 === 1; y += many ? 1 : 0.1; ys.push(y); weeks.push({ week: addDays(day0, i * 7), sets: { chest: many ? 14 : 6 } }); }
    const r = volumeInsight([lift('a', 'chest', ys)], weeks); expect(r.ready).toBe(true); expect(r.text.he).toMatch(/^בתקופות עם כ-14 סטים/);
  });
  it('good and bad months shared by all lifts are not taken for an effect of volume', () => {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; const noise = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7; let wrong = 0, ready = 0;
    for (let k = 0; k < 300; k++) { const blocks = 14; const month = Array.from({ length: blocks }, noise), sets = Array.from({ length: blocks }, () => 6 + Math.floor(rnd() * 10)); const lifts = ['a', 'b', 'c', 'd'].map((n) => { let y = 100; return lift(n, 'chest', Array.from({ length: blocks * 4 }, (_, i) => (y += month[Math.floor(i / 4)]! + noise() * 0.5))); }); const weeks = Array.from({ length: blocks * 4 }, (_, i) => ({ week: addDays(day0, i * 7), sets: { chest: sets[Math.floor(i / 4)]! } })); const r = volumeInsight(lifts, weeks); if (r.ready) { ready++; if (/ההתקדמות הייתה/.test(r.text.he)) wrong++; } }
    expect(ready).toBeGreaterThan(200); expect(wrong / ready).toBeLessThan(0.09);
  });
  it('a level from years ago is not "just before" a program change', () => { const y = [50, 50, 50, 100, 100, 100, 100]; const l = lift('a', 'chest', y); const old = { ...l, pts: l.pts.map((p, i) => (i < 3 ? { ...p, date: addDays(p.date, -1000) } : p)) }; expect(programInsight([old, old], [addDays(day0, 21)]).ready).toBe(false); });
  it('sessions without a load give no trend on a loaded exercise', () => { const h = [12, 11, 10, 9, 8, 7].map((reps, i) => ({ sessionId: `s${i}`, date: addDays(day0, i * 5), at: i, position: 0, sets: [{ weight: null, reps, certainty: 'unknown' }] })).reverse() as never; expect(trend(h)).toMatchObject({ status: 'insufficient', n: 0 }); expect(isPlateau(h)).toBe(false); expect(trend(h, true).status).toBe('down'); });
  it('a program change is judged on the exercises that stayed', () => { const y = [100, 100, 100, 104, 105, 106, 107]; const r = programInsight([lift('a', 'chest', y), lift('b', 'lats', y), lift('new', 'quads', [50, 52])], [addDays(day0, 21)]); expect(r.ready).toBe(true); expect(r.text.he).toMatch(/מתוך 2 תרגילים שנשארו: 2 עלו, 0 ירדו/); });
});
describe('one verdict per exercise', () => {
  const hist = (from: string, n: number) => Array.from({ length: n }, (_, i) => ({ sessionId: `${from}${i}`, date: addDays(from, -i), at: Date.parse(addDays(from, -i)), sets: [], position: 0 }));
  it('a machine left behind is not the current one, and one visit elsewhere does not change it', () => { const old = { hist: hist('2026-01-10', 9) }, now = { hist: hist('2026-03-10', 3) }; expect(current([old, now])).toBe(now); const visit = { hist: hist('2026-03-12', 1) }; expect(current([visit, now])).toBe(now); });
});
