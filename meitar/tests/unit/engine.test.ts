import { mkProfile } from './fixtures';
import { describe, expect, it } from 'vitest';
import type { Meal, BodyMeasure, Session, SetLog, WithId } from '../../src/shared/model';
import { SCHEMAS } from '../../src/shared/model';
import { adviseLoad } from '../../src/shared/engine/progression';
import { exposures } from '../../src/shared/engine/history';
import { isPlateau, records, trend, volume } from '../../src/shared/engine/analytics';
import { planWarmup } from '../../src/shared/engine/warmup';
import { learnRest, recommendRest } from '../../src/shared/engine/rest';
import { PRESCRIPTIONS, prescribe } from '../../src/shared/engine/defaults';
import { adaptProgram, alternativesFor, generateProgram, nextDay } from '../../src/shared/engine/planner';
import { bmr, initialTarget, proposeTarget, weightTrend } from '../../src/shared/engine/nutrition';
import { readiness, sleepVsPerformance } from '../../src/shared/engine/recovery';
import { addDays, type SetRow } from '../../src/shared/engine/util';
import { nextHlc } from '../../src/shared/hlc';
import { EXERCISES } from '../../src/shared/content/exercises';

let n = 0;
export const mkSet = (o: Partial<SetLog> & { sessionId: string }): SetRow => ({ id: `s${++n}`, itemId: `i-${o.exerciseId ?? 'ex'}`, exerciseId: 'ex', machineId: null, kind: 'work', order: n, weight: 100, load: 'total', reps: 5, repsMax: null, partials: 0, side: 'both', rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', restTargetSec: null, restSec: null, restMeasured: false, certainty: 'exact', note: '', at: n, ...o });
export const mkSession = (id: string, date: string, o: Partial<Session> = {}): WithId<Session> => ({ id, name: 'x', date, startedAt: new Date(`${date}T10:00:00`).getTime(), endedAt: null, status: 'done', programId: null, programRevision: null, dayId: null, gymId: null, items: [], readiness: null, note: '', ...o });

const TODAY = '2026-12-27';
const hist = (days: [string, Partial<SetLog>[]][]) => {
  const ses = new Map(days.map(([d], i) => [`S${i}`, mkSession(`S${i}`, d)]));
  return exposures(days.flatMap(([, s], i) => s.map((x) => mkSet({ sessionId: `S${i}`, ...x }))), ses, 'ex', null);
};
const advise = (reps: number[], extra: Partial<SetLog> = {}, o = {}) => adviseLoad({ repMin: 4, repMax: 6, sets: 2, increment: 5, today: TODAY, history: hist([['2026-12-24', reps.map((r) => ({ reps: r, ...extra }))]]), ...o });

describe('double progression 4–6', () => {
  it.each([[[5, 5]], [[6, 5]], [[7, 5]]])('%j holds', (r) => { const a = advise(r); expect(a.action).toBe('hold'); expect(a.weight).toBe(100); });
  it('7/7 increases by the machine step', () => { expect(advise([7, 7])).toMatchObject({ action: 'increase', weight: 105 }); expect(advise([7, 7], {}, { increment: 2.5 }).weight).toBe(102.5); });
  it('poor technique, reduced ROM, pain or a missing set block an increase', () => {
    expect(advise([7, 7], { technique: 'poor' }).action).toBe('hold'); expect(advise([7, 7], { rom: 'reduced' }).action).toBe('hold');
    expect(advise([7, 7], { pain: 5 }).action).toBe('hold'); expect(advise([8]).action).toBe('hold');
  });
  it('partials never count as full reps', () => expect(advise([6, 6], { partials: 3 }).action).toBe('hold'));
  it('unknown weight is never invented', () => expect(advise([7, 7], { weight: null })).toMatchObject({ action: 'calibrate', weight: null }));
  it('estimated weight is flagged', () => expect(advise([6, 6], { certainty: 'estimated' }).estimated).toBe(true));
  it('one weak session holds, two in a row reduce', () => {
    expect(advise([3, 3]).action).toBe('hold');
    expect(adviseLoad({ repMin: 4, repMax: 6, sets: 2, increment: 5, today: TODAY, history: hist([['2026-12-20', [{ reps: 3 }, { reps: 3 }]], ['2026-12-24', [{ reps: 3 }, { reps: 2 }]]]) })).toMatchObject({ action: 'decrease', weight: 95 });
  });
  it('coarse jumps ask for more reps first', () => expect(advise([7, 7], { weight: 10 }).action).toBe('hold'));
  it('unilateral pairs follow the weaker side and count as one set', () => {
    const h = hist([['2026-12-24', [{ reps: 7, side: 'left' }, { reps: 7, side: 'right' }, { reps: 7, side: 'left' }, { reps: 5, side: 'right' }]]]);
    expect(h[0]!.sets.map((s) => s.reps)).toEqual([7, 5]); expect(adviseLoad({ repMin: 4, repMax: 6, sets: 2, increment: 5, today: TODAY, history: h }).action).toBe('hold');
  });
  it('long break eases back in', () => expect(adviseLoad({ repMin: 4, repMax: 6, sets: 2, increment: 5, today: TODAY, history: hist([['2026-10-01', [{ reps: 7 }, { reps: 7 }]]]) })).toMatchObject({ action: 'decrease', weight: 90 }));
});

describe('history & analytics', () => {
  it('different machines are never mixed', () => {
    const ses = new Map([['a', mkSession('a', '2026-12-01')]]); const sets = [mkSet({ sessionId: 'a', machineId: 'm1' }), mkSet({ sessionId: 'a', machineId: 'm2', weight: 200 })];
    expect(exposures(sets, ses, 'ex', 'm1')[0]!.sets.map((s) => s.weight)).toEqual([100]);
  });
  it('warm-ups are excluded from volume; indirect work is separate; L+R is one set', () => {
    const look = () => ({ primary: ['chest'], secondary: ['triceps'] }) as never;
    const v = volume([mkSet({ sessionId: 'a', kind: 'warmup' }), mkSet({ sessionId: 'a' }), mkSet({ sessionId: 'a', side: 'left' }), mkSet({ sessionId: 'a', side: 'right' })], look);
    expect(v.chest).toEqual({ direct: 2, indirect: 0 }); expect(v.triceps).toEqual({ direct: 0, indirect: 2 });
  });
  it('estimates never become records', () => expect(records(hist([['2026-12-01', [{ weight: 90, reps: 5 }]], ['2026-12-08', [{ weight: 200, reps: 5, certainty: 'estimated' }]]])).heaviest?.weight).toBe(90));
  it('trend needs four sessions over two weeks', () => {
    expect(trend(hist([['2026-12-01', [{}]], ['2026-12-08', [{ reps: 6 }]], ['2026-12-20', [{ reps: 7 }]]])).status).toBe('insufficient');
    expect(trend(hist([['2026-12-01', [{}]], ['2026-12-08', [{ reps: 6 }]], ['2026-12-15', [{ reps: 7 }]], ['2026-12-22', [{ reps: 8 }]]])).status).toBe('up');
  });
  it('plateau needs a real stretch without a new best', () => {
    const flat = Array.from({ length: 7 }, (_, i): [string, Partial<SetLog>[]] => [addDays('2026-11-10', i * 6), [{ reps: 5 }, { reps: 5 }]]); expect(isPlateau(hist(flat))).toBe(true); expect(isPlateau(hist(flat.slice(0, 3)))).toBe(false);
  });
});

describe('warm-up & rest', () => {
  const ex = { compound: true, primary: ['chest'], secondary: [], stresses: [], load: 'total' } as never;
  const base = { workWeight: 115, exercise: ex, repMax: 6, increment: 5, warmedDirect: new Set<never>(), experience: 'advanced' as const, limitedAreas: new Set<string>(), routine: null };
  it('ramps below the work weight and shrinks when warm', () => {
    const w = planWarmup(base); expect(w.map((s) => [s.weight, s.reps, s.restSec])).toEqual([[45, 8, 45], [75, 4, 60], [100, 2, 120]]);
    expect(planWarmup({ ...base, workWeight: 200 })).toHaveLength(3);
    expect(planWarmup({ ...base, exercise: { compound: false, primary: ['chest'], secondary: [], stresses: [], load: 'total' }, warmedIndirect: new Set(['chest'] as never[]) }).map((s) => s.reps)).toEqual([4]);
    expect(w.every((s) => s.weight! < 115 && s.weight! % 5 === 0)).toBe(true);
    expect(planWarmup({ ...base, warmedDirect: new Set(['chest'] as never[]) }).length).toBeLessThan(w.length);
    expect(planWarmup({ ...base, routine: [] })).toEqual([]);
  });
  it('unknown work weight yields percentages, not numbers', () => expect(planWarmup({ ...base, workWeight: null }).every((s) => s.weight === null)).toBe(true));
  it('rest rises after failure and honours a fixed choice', () => {
    const p = PRESCRIPTIONS.hypertrophy.advanced; expect(recommendRest(p, ex, { failure: true, rir: 0 }, null, null)).toBeGreaterThan(recommendRest(p, ex, null, null, null)); expect(recommendRest(p, ex, null, null, 77)).toBe(77);
  });
  it('rest learning stays silent without contrast', () => expect(learnRest([mkSet({ sessionId: 'a' }), mkSet({ sessionId: 'a', restSec: 120 })]).suggest).toBeNull());
});

describe('planner', () => {
  let k = 0; const deps = { library: EXERCISES, uid: () => `u${++k}`, now: 0 };
  it.each([1, 2, 3, 4, 5, 6, 7])('%i days fits schedule, time and schema', (d) => {
    const p = generateProgram(mkProfile({ daysPerWeek: d }), deps); expect(p.days.length).toBe(Math.min(6, Math.max(2, d))); expect(() => SCHEMAS.program.parse(p)).not.toThrow(); expect(p.days.every((x) => x.items.length >= 3)).toBe(true);
  });
  it('4–6 to failure is not imposed on others', () => {
    const p = generateProgram(mkProfile({ experience: 'beginner', daysPerWeek: 3 }), deps); const i = p.days.flatMap((d) => d.items); expect(i.every((x) => x.rir >= 1 && x.repMax >= 8)).toBe(true);
    const own = prescribe(mkProfile({ principles: { workSets: 2, repMin: 4, repMax: 6, rir: 0 } }), { primary: ['biceps'], compound: false }, 'x'); expect(own).toMatchObject({ sets: 2, repMin: 4, repMax: 6, rir: 0 });
  });
  it('a muscle can have its own goal', () => expect(prescribe(mkProfile({ muscleGoals: { lats: ['strength'] } }), { primary: ['lats'], compound: true }, 'x').goal).toBe('strength'));
  it('significant ankle limits remove ankle-heavy lifts; dislikes are respected', () => {
    const p = generateProgram(mkProfile({ limitations: [{ area: 'ankle', kind: 'range', severity: 'significant', note: '' }], dislikes: ['leg-press'] }), deps); const lib = new Map(EXERCISES.map((e) => [e.id, e]));
    for (const i of p.days.flatMap((d) => d.items)) { const e = lib.get(i.exerciseId)!; expect(e.id).not.toBe('leg-press'); if (e.pattern !== 'mobility' && e.pattern !== 'calf_raise') expect(e.stresses).not.toContain('ankle'); }
  });
  it.each([['bodyweight', 'band'], ['dumbbell', 'bench', 'bodyweight']] as const)('works with limited gear %#', (...eq) => {
    const p = generateProgram(mkProfile({ equipment: [...eq] }), deps); const lib = new Map(EXERCISES.map((e) => [e.id, e])); expect(p.days.flatMap((d) => d.items).every((i) => lib.get(i.exerciseId)!.equipment.every((q) => (eq as readonly string[]).includes(q) || q === 'bodyweight'))).toBe(true); expect(p.days.every((d) => d.items.length >= 3)).toBe(true);
  });
  it('missing workouts does not reset the queue', () => { const p = { days: [{ id: 'A', name: '', items: [] }, { id: 'B', name: '', items: [] }] }; expect(nextDay(p, [{ dayId: 'A', startedAt: 1 }]).id).toBe('B'); expect(nextDay(p, []).id).toBe('A'); });
  it('a loaded press is not answered with push-ups first', () => { for (const id of ['incline-machine-press', 'machine-chest-press', 'barbell-bench-press']) { const e = EXERCISES.find((x) => x.id === id); if (!e) continue; const top = alternativesFor(id, mkProfile(), EXERCISES, 3); expect(top.length).toBe(3); expect(top.every((x) => x.load !== 'bodyweight'), top.map((x) => x.id).join()).toBe(true); } });
  it('goal change keeps exercises', () => { const p = generateProgram(mkProfile(), deps); const a = adaptProgram(p.days, mkProfile({ goals: ['strength'] }), EXERCISES); expect(a.changes.length).toBeGreaterThan(0); expect(a.days.map((d) => d.items.map((i) => i.exerciseId))).toEqual(p.days.map((d) => d.items.map((i) => i.exerciseId))); });
});

describe('nutrition', () => {
  const body = (w: number[], step = 2): BodyMeasure[] => w.map((x, i) => ({ date: addDays('2026-12-07', i * step), weightKg: x, fatPct: null, fatMethod: null, girths: {} }));
  const meals = (k: number, d = 20): Meal[] => Array.from({ length: d }, (_, i) => ({ date: addDays('2026-12-07', i), at: 0, slot: 'lunch', note: '', scanId: null, items: [{ name: 'x', foodId: null, grams: null, source: 'user', estimated: false, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 1, preparation: '', macros: { kcal: k, protein: 150, carbs: 200, fat: 80, fiber: null } }] }));
  it('Mifflin–St Jeor', () => expect(bmr(80, 180, 25, 'male')).toBe(1805));
  it('minors get no calculated target at all; lean adults never get a deficit', () => {
    expect(initialTarget({ profile: mkProfile({ birthDate: '2010-01-01', bodyGoal: 'lose' }), weightKg: 70, today: TODAY })).toBeNull();
    const lean = initialTarget({ profile: mkProfile({ bodyGoal: 'lose' }), weightKg: 58, today: TODAY })!; expect(lean.target.macros.kcal).toBeGreaterThanOrEqual(lean.tdee - 10);
  });
  it('one weigh-in barely moves the trend', () => { const t = weightTrend(body([80, 80, 80, 83])); expect(t.at(-1)!.trend).toBeLessThan(80.7); });
  // The capped step itself is covered in nutrition.test.ts, with days marked complete and the follow-up questions answered.
  it('a target never moves on thin data or on days nobody marked complete', () => {
    const p = mkProfile(); const cur = { ...initialTarget({ profile: p, weightKg: 80, today: '2026-12-01' })!.target };
    expect(proposeTarget(p, cur, body([80, 79]), meals(2000), TODAY)).toBeNull(); expect(proposeTarget(p, cur, body(Array(10).fill(80)), meals(3300), TODAY)).toBeNull();
  });
});

describe('recovery', () => {
  it('no data → unknown, short sleep → options not orders', () => { expect(readiness(null, null).level).toBe('unknown'); const r = readiness({ date: TODAY, bedAt: null, wakeAt: null, minutes: 240, quality: 2, asleepKnown: true, inBedMinutes: null, tz: '' }, { date: TODAY, fatigue: 4, soreness: null, stress: null, readiness: 2, motivation: null, soreMuscles: [], note: '' }); expect(r.level).toBe('low'); expect(r.options.length).toBeGreaterThan(1); });
  it('no conclusions from thin data', () => expect(sleepVsPerformance([], []).status).toBe('insufficient'));
});

describe('spec table: 4–6 reps, two sets', () => {
  const day = (sets: Partial<SetLog>[], date = '2026-12-20') => { const ses = new Map([['T', mkSession('T', date)]]); return exposures(sets.map((s) => mkSet({ sessionId: 'T', ...s })), ses, 'ex', null); };
  const run = (sets: Partial<SetLog>[]) => adviseLoad({ repMin: 4, repMax: 6, sets: 2, increment: 5, today: TODAY, history: day(sets) });
  it.each([[5, 5], [6, 5], [7, 5]])('%i/%i holds', (a, b) => expect(run([{ reps: a }, { reps: b }])).toMatchObject({ action: 'hold', weight: 100 }));
  it.each([[6, 6], [7, 6], [7, 7], [7, 9]])('%i/%i goes up one available step', (a, b) => expect(run([{ reps: a }, { reps: b }])).toMatchObject({ action: 'increase', weight: 105 }));
  it('6.5/6.5 records partials without an increase', () => { const r = run([{ reps: 6, partials: 1 }, { reps: 6, partials: 1 }]); expect(r.action).toBe('hold'); expect(r.reason.en).toContain('partials'); });
  it('an unverified load must be confirmed first', () => expect(run([{ reps: 7, certainty: 'unverified' }, { reps: 9, certainty: 'unverified' }])).toMatchObject({ action: 'hold', weight: 100, verify: true }));
  it('another machine starts a new baseline', () => expect(adviseLoad({ repMin: 4, repMax: 6, sets: 2, increment: 5, today: TODAY, history: exposures([mkSet({ sessionId: 'T', reps: 7 }), mkSet({ sessionId: 'T', reps: 7 })], new Map([['T', mkSession('T', '2026-12-20')]]), 'ex', 'other') }).action).toBe('calibrate'));
  it('changed technique holds', () => expect(run([{ reps: 7 }, { reps: 7, technique: 'poor' }]).action).toBe('hold'));
  it('each side counts: 7/7 left with 5/5 right holds and is two sets, not four', () => { const h = day([7, 7].flatMap((r) => [{ side: 'left' as const, reps: r }, { side: 'right' as const, reps: 5 }])); expect(h[0]!.sets).toHaveLength(2); expect(h[0]!.sets[0]!.weight).toBe(100); expect(adviseLoad({ repMin: 4, repMax: 6, sets: 2, increment: 5, today: TODAY, history: h }).action).toBe('hold'); });
  it('one missing side holds', () => expect(run([{ side: 'left', reps: 7 }, { side: 'left', reps: 7 }]).action).toBe('hold'));
});

it('hlc is monotonic even when the clock goes backwards', () => { const a = nextHlc(null, 'deadbeef', 1000); const b = nextHlc(a, 'deadbeef', 500); expect(b > a).toBe(true); });
