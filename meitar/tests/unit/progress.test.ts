import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../src/shared/content/exercises';
import type { GoalLog, Machine, Meal, WithId } from '../../src/shared/model';
import { addDays, type SetRow } from '../../src/shared/engine/util';
import { analyze, averageVolume, foodDays, goalChanges, recordEvents, shifts, side, targetOn, trendOf } from '../../src/app/screens/progress/model';
import { mkSession, mkSet } from './fixtures';

const lib = new Map(EXERCISES.map((e) => [e.id, e])); const look = (id: string) => lib.get(id); const TODAY = '2026-12-27';
const EX = EXERCISES.find((e) => e.compound && e.load === 'total' && e.primary.includes('chest') && e.pattern !== 'mobility')!.id, BW = EXERCISES.find((e) => e.load === 'bodyweight' && e.compound && e.pattern === 'vertical_pull')!.id;
const mk = (rows: [string, Partial<SetRow>[]][], machines: WithId<Machine>[] = []) => analyze(rows.flatMap(([, l], i) => l.map((s) => mkSet({ sessionId: `S${i}`, exerciseId: EX, ...s }))), rows.map(([d], i) => mkSession(`S${i}`, d, { endedAt: new Date(`${d}T11:00:00`).getTime() })), machines, look, TODAY);
const run = (w: number[], o: Partial<SetRow> = {}) => mk(w.map((x, i) => [addDays('2026-11-01', i * 5), [{ weight: x, ...o }]]));

describe('tracks', () => {
  it('machines are never mixed', () => { const d = mk([['2026-12-01', [{ weight: 100, machineId: 'a' }]], ['2026-12-05', [{ weight: 40, machineId: 'b' }]], ['2026-12-09', [{ weight: 100 }]]]); expect(d.tracks).toHaveLength(3); expect(d.tracks.every((t) => t.pts.length === 1)).toBe(true); });
  it('warm-ups and the workout still running are left out', () => { const sets = [mkSet({ sessionId: 'a', exerciseId: EX }), mkSet({ sessionId: 'a', exerciseId: EX, kind: 'warmup', weight: 200 }), mkSet({ sessionId: 'b', exerciseId: EX, weight: 5 })]; const d = analyze(sets, [mkSession('a', '2026-12-01'), mkSession('b', TODAY, { status: 'active' })], [], look, TODAY); expect(d.sets).toHaveLength(1); expect(d.tracks[0]!.records.heaviest!.weight).toBe(100); });
  it('estimated and unknown loads: hollow point, no record; no point at all', () => { const d = mk([['2026-12-01', [{ weight: 100 }]], ['2026-12-04', [{ weight: 130, certainty: 'estimated' }]], ['2026-12-07', [{ weight: null, certainty: 'unverified' }]]]); const t = d.tracks[0]!; expect(t.pts.map((p) => p.hollow)).toEqual([false, true]); expect(t.records.heaviest!.weight).toBe(100); expect(d.events).toEqual([]); });
  it('bodyweight counts reps, only at the current load', () => { const d = mk([['2026-12-01', [{ weight: 0, reps: 12 }]], ['2026-12-04', [{ weight: 10, reps: 6 }]], ['2026-12-08', [{ weight: 10, reps: 7 }]], ['2026-12-12', [{ weight: 10, reps: 8 }]]].map(([a, l]) => [a, (l as object[]).map((s) => ({ ...s, exerciseId: BW, load: 'bodyweight' }))]) as never); const t = d.tracks[0]!; expect(t.metric).toBe('reps'); expect(t.atLoad).toBe(10); expect(t.pts.map((p) => p.y)).toEqual([6, 7, 8]); });
});
describe('trend', () => {
  it('needs four sessions over two weeks', () => { expect(trendOf(run([100, 105, 110]).tracks[0]!, '2026-01-01').status).toBe('insufficient'); expect(trendOf(run([100, 105, 110, 115]).tracks[0]!, '2026-01-01').status).toBe('up'); });
  it('wobble is steady, a slide is a decline', () => { expect(trendOf(run([100, 104, 99, 103, 98, 102, 101]).tracks[0]!, '2026-01-01').status).toBe('flat'); expect(trendOf(run([110, 108, 106, 103, 101]).tracks[0]!, '2026-01-01').status).toBe('down'); });
  it('one bad day can’t turn a steady line into a decline', () => expect(trendOf(run([100, 100, 100, 100, 100, 100, 80]).tracks[0]!, '2026-01-01').status).toBe('flat'));
});
describe('records', () => {
  it('the first session is a baseline, not a record', () => { const d = mk([['2026-12-01', [{ weight: 100, reps: 5 }]], ['2026-12-05', [{ weight: 100, reps: 6 }, { weight: 100, reps: 6 }]], ['2026-12-09', [{ weight: 100, reps: 6 }]]]); expect(recordEvents('k', d.tracks[0]!.hist)).toEqual([{ date: '2026-12-05', sessionId: 'S1', key: 'k', kind: 'e1rm', weight: 100, reps: 6, before: { weight: 100, reps: 5 } }]); });
  it('more reps at a lighter load is a rep record', () => { const d = mk([['2026-12-01', [{ weight: 100, reps: 6 }, { weight: 80, reps: 6 }]], ['2026-12-05', [{ weight: 80, reps: 8 }]]]); expect(d.events[0]).toMatchObject({ kind: 'reps', weight: 80, reps: 8, before: { weight: 80, reps: 6 } }); });
});
describe('volume and comparison', () => {
  it('a left–right pair is one set, indirect is separate, the running week stays out of a longer average', () => { const d = mk([['2026-12-14', [{ side: 'left' }, { side: 'right' }, {}]], [TODAY, [{}, {}, {}]]]); const m = averageVolume(d, 'month'); expect(m.partial).toBe(false); expect(m.rows.find((r) => r.muscle === 'chest')!.direct).toBe(1); expect(m.weeks).toBe(2); expect(averageVolume(d, 'week').rows.find((r) => r.muscle === 'chest')!.direct).toBe(3); });
  it('periods compare the same machine and need two sessions each', () => { const d = mk([['2026-10-01', [{ weight: 100 }]], ['2026-10-05', [{ weight: 100 }]], ['2026-12-01', [{ weight: 110 }]], ['2026-12-05', [{ weight: 110 }]]]); const a = side(d, '2026-10-01', '2026-10-31'), b = side(d, '2026-12-01', '2026-12-31'); expect(a.workouts).toBe(2); expect(a.minutes).toBe(60); expect(shifts(d, a, b)[0]!.change).toBeCloseTo(10); expect(shifts(d, a, side(d, '2026-12-01', '2026-12-02'))).toEqual([]); });
});
describe('time axes', () => {
  it('a day without food is absent, not zero', () => { const meal = (date: string, kcal: number): Meal => ({ date, at: 0, slot: 'lunch', note: '', scanId: null, items: [{ name: 'x', macros: { kcal, protein: 1, carbs: 0, fat: 0, fiber: null } } as never] }); const f = foodDays([meal('2026-12-01', 500), meal('2026-12-03', 700), meal('2026-12-01', 100)], new Map([['2026-12-03', false]])); expect(f.map((x) => [x.date, x.kcal, x.complete])).toEqual([['2026-12-01', 600, null], ['2026-12-03', 700, false]]); });
  it('old days are read against the target that applied then', () => { const T = (from: string, kcal: number) => ({ from, macros: { kcal } }) as never; expect(targetOn([T('2026-01-01', 2000), T('2026-06-01', 2500)], '2026-03-01')!.macros.kcal).toBe(2000); expect(targetOn([T('2026-06-01', 2500)], '2026-03-01')).toBeNull(); });
  it('the first goal is not a change', () => { const g = (at: number, goals: GoalLog['goals'], bodyGoal: GoalLog['bodyGoal']): GoalLog => ({ date: '2026-01-01', at, goals, bodyGoal, note: '' }); expect(goalChanges([g(3, ['strength'], 'gain'), g(1, ['health'], 'maintain'), g(2, ['strength'], 'maintain')]).map((x) => [x.training, x.body])).toEqual([[true, false], [false, true]]); });
});
it('five years, 20,000 sets: analysed fast enough to feel instant', () => {
  const ids = EXERCISES.filter((e) => e.pattern !== 'mobility').slice(0, 40).map((e) => e.id); const ses = Array.from({ length: 900 }, (_, i) => mkSession(`s${i}`, addDays(TODAY, -2 * (900 - i)))); const sets = ses.flatMap((s, i) => Array.from({ length: 23 }, (_, k) => mkSet({ sessionId: s.id, exerciseId: ids[(i + (k >> 1)) % 40]!, weight: 50 + (i % 60), restSec: 120 })));
  analyze(sets.slice(0, 500), ses, [], look, TODAY); const t0 = performance.now(); const d = analyze(sets, ses, [], look, TODAY); const ms = performance.now() - t0; console.info(`analyse ${sets.length} sets: ${Math.round(ms)} ms`); expect(d.sets.length).toBe(20_700); expect(ms).toBeLessThan(1500);
});
