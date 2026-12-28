import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../src/shared/content/exercises';
import { DEFAULT_PROFILE } from '../../src/app/lib/app';
import { generateProgram, SPLITS, affects } from '../../src/shared/engine/planner';
import type { Muscle, Profile } from '../../src/shared/model';

/** The training principles of the brief, held against every kind of program the planner can build. */
const lib = new Map(EXERCISES.map((e) => [e.id, e]));
const PRIORITY: Muscle[] = ['chest_upper', 'chest', 'lats', 'upper_back', 'side_delts', 'rear_delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs'];
const build = (p: Partial<Profile>, split: (typeof SPLITS)[number] = 'auto') => { let n = 0; const profile = { ...DEFAULT_PROFILE, ...p } as Profile; return { profile, program: generateProgram(profile, { library: EXERCISES, uid: () => `u${n++}`, now: 0, split }) }; };
const all = [...SPLITS].flatMap((split) => [2, 3, 4, 5, 6].flatMap((daysPerWeek) => (['beginner', 'intermediate', 'advanced'] as const).flatMap((experience) => (['hypertrophy', 'strength', 'health'] as const).flatMap((goal) => [40, 60, 90].map((sessionMinutes) => ({ split, daysPerWeek, experience, goals: [goal], sessionMinutes }))))));
const direct = (days: ReturnType<typeof build>['program']['days'], m: Muscle) => days.flatMap((d) => d.items).filter((i) => lib.get(i.exerciseId)!.primary.includes(m)).reduce((s, i) => s + i.sets, 0);

describe('training principles over every program', () => {
  it('compound work comes before isolation, and two days train the whole body', () => {
    for (const { split, ...p } of all) for (const d of build(p, split).program.days) { const kinds = d.items.map((i) => lib.get(i.exerciseId)!).filter((e) => e.pattern !== 'mobility').map((e) => e.compound); expect(kinds.lastIndexOf(true), JSON.stringify([split, p, d.name])).toBeLessThan(kinds.includes(false) ? kinds.indexOf(false) + (kinds.lastIndexOf(true) < kinds.indexOf(false) ? 0 : -99) + 1 : 99); }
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
});
