import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../src/shared/content/exercises';
import { DEFAULT_PROFILE } from '../../src/app/lib/app';
import { generateProgram, SPLITS, affects } from '../../src/shared/engine/planner';
import { orderDay } from '../../src/shared/engine/order';
import type { Muscle, Profile } from '../../src/shared/model';

/** The training principles of the brief, held against every kind of program the planner can build. */
const lib = new Map(EXERCISES.map((e) => [e.id, e]));
const PRIORITY: Muscle[] = ['chest_upper', 'chest', 'lats', 'upper_back', 'side_delts', 'rear_delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs'];
const build = (p: Partial<Profile>, split: (typeof SPLITS)[number] = 'auto') => { let n = 0; const profile = { ...DEFAULT_PROFILE, ...p } as Profile; return { profile, program: generateProgram(profile, { library: EXERCISES, uid: () => `u${n++}`, now: 0, split }) }; };
const all = [...SPLITS].flatMap((split) => [2, 3, 4, 5, 6].flatMap((daysPerWeek) => (['beginner', 'intermediate', 'advanced'] as const).flatMap((experience) => (['hypertrophy', 'strength', 'health'] as const).flatMap((goal) => [40, 60, 90].map((sessionMinutes) => ({ split, daysPerWeek, experience, goals: [goal], sessionMinutes }))))));
const direct = (days: ReturnType<typeof build>['program']['days'], m: Muscle) => days.flatMap((d) => d.items).filter((i) => lib.get(i.exerciseId)!.primary.includes(m)).reduce((s, i) => s + i.sets, 0);

describe('training principles over every program', () => {
  it('compound work comes before isolation, and two days train the whole body', () => {
    // Chest and back that take turns at the start are the one exception (tested below); everything after them keeps the rule.
    const kindsOf = (d: { items: { exerciseId: string }[] }, turns: boolean) => d.items.map((i) => lib.get(i.exerciseId)!).filter((e) => e.pattern !== 'mobility' && !(turns && ['chest', 'chest_upper', 'lats', 'upper_back'].includes(e.primary[0]!))).map((e) => e.compound);
    for (const { split, ...p } of all) for (const d of build(p, split).program.days) { const has = (l: string[]) => d.items.some((i) => l.includes(lib.get(i.exerciseId)!.primary[0]!)); const kinds = kindsOf(d, has(['chest', 'chest_upper']) && has(['lats', 'upper_back'])); if (kinds.includes(false)) expect(kinds.lastIndexOf(true), JSON.stringify([split, p, d.name])).toBeLessThan(kinds.indexOf(false)); }
    for (const d of build({ daysPerWeek: 2 }).program.days) { const hit = new Set(d.items.flatMap((i) => lib.get(i.exerciseId)!.primary)); expect(['quads', 'hamstrings', 'glutes'].some((m) => hit.has(m as Muscle))).toBe(true); expect(['chest', 'chest_upper'].some((m) => hit.has(m as Muscle))).toBe(true); expect(['lats', 'upper_back'].some((m) => hit.has(m as Muscle))).toBe(true); }
  });
  it('a weak point is trained directly, never less than without the wish, and early among its kind', () => {
    const bad: string[] = [];
    for (const { split, ...p } of all.filter((x) => x.goals[0] === 'hypertrophy')) for (const m of PRIORITY) {
      const plain = direct(build(p, split).program.days, m), wished = direct(build({ ...p, priorityMuscles: [m] }, split).program.days, m);
      if (wished === 0 || wished < plain) bad.push(`${split} ${p.daysPerWeek}d ${p.sessionMinutes}min ${p.experience} ${m}: ${plain} → ${wished}`);
    }
    expect(bad).toEqual([]);
  });
  it('a personal method is followed exactly, with no silent third set', () => {
    for (const { split, ...p } of all) for (const i of build({ ...p, principles: { workSets: 2, repMin: 4, repMax: 6, rir: 0 } }, split).program.days.flatMap((d) => d.items)) if (lib.get(i.exerciseId)!.pattern !== 'mobility') expect([i.sets, i.repMin, i.repMax, i.rir]).toEqual([2, 4, 6, 0]);
  });
  it('limits and dislikes are kept in every split', () => {
    const limit = { area: 'ankle', kind: 'pain', severity: 'significant', note: '' } as unknown as Profile['limitations'][number];
    for (const { split, ...p } of all) for (const i of build({ ...p, limitations: [limit], dislikes: ['romanian-deadlift'] }, split).program.days.flatMap((d) => d.items)) { expect(i.exerciseId).not.toBe('romanian-deadlift'); const e = lib.get(i.exerciseId)!; if (e.pattern !== 'mobility') expect(affects(limit, e), e.id).toBe(false); }
  });

  const area = (id: string) => { const m = lib.get(id)!.primary[0]!; return m === 'chest' || m === 'chest_upper' ? 'chest' : m === 'lats' || m === 'upper_back' ? 'back' : m; };
  const moves = (d: { items: { exerciseId: string }[] }) => d.items.filter((i) => lib.get(i.exerciseId)!.pattern !== 'mobility').map((i) => area(i.exerciseId));
  it('without a priority muscle, upper and full-body days open with chest and back taking turns', () => {
    let seen = 0;
    for (const { split, ...p } of all) for (const d of build(p, split).program.days) {
      const l = moves(d); if (!l.includes('chest') || !l.includes('back')) continue; seen++; const tag = JSON.stringify([split, p, l]);
      const pairs = Math.min(l.filter((x) => x === 'chest').length, l.filter((x) => x === 'back').length);
      expect(['chest', 'back'], tag).toContain(l[0]); expect(['chest', 'back'], tag).toContain(l[1]); expect(l[0], tag).not.toBe(l[1]); expect(pairs).toBeGreaterThan(0);
      // The same muscle twice in a row only when everything that is left trains that muscle.
      l.forEach((x, i) => { if (i && x === l[i - 1]) expect(new Set(l.slice(i)).size, tag).toBe(1); });
    }
    expect(seen).toBeGreaterThan(100);
  });
  it('the order changes nothing else, and a priority muscle switches it off', () => {
    const e = (id: string) => lib.get(id)!; const ids = ['barbell-back-squat', ...EXERCISES.filter((x) => ['chest', 'back', 'biceps', 'triceps'].includes(area(x.id))).slice(0, 14).map((x) => x.id)].filter((x) => lib.has(x));
    const out = orderDay(ids, e, { priority: new Set(), compoundFirst: true }); expect([...out].sort()).toEqual([...ids].sort()); expect(ids.length).toBeGreaterThan(8);
    expect(orderDay(ids, e, { priority: new Set<Muscle>(['biceps']), compoundFirst: true })).toBe(ids);
    const legs = EXERCISES.filter((x) => ['quads', 'hamstrings'].includes(x.primary[0]!)).slice(0, 5).map((x) => x.id); expect(orderDay(legs, e, { priority: new Set(), compoundFirst: true })).toBe(legs);
    for (const { split, ...p } of all.filter((x) => x.goals[0] === 'hypertrophy')) { const a = build({ ...p, priorityMuscles: ['side_delts'] }, split).program; expect(a.rationale.some((r) => r.en.includes('taking turns'))).toBe(false); }
  });
  it('two chest and two back exercises go chest, back, chest, back', () => {
    const pick = (a: string, n: number) => EXERCISES.filter((x) => area(x.id) === a && x.compound).slice(0, n).map((x) => x.id); const mixed = [...pick('chest', 2), ...pick('back', 2)];
    expect(orderDay(mixed, (id) => lib.get(id)!, { priority: new Set(), compoundFirst: true }).map(area)).toEqual(['chest', 'back', 'chest', 'back']);
  });
});
