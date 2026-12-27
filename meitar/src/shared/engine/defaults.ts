import type { Exercise, Goal, Muscle, Principles, Profile } from '../model';

/** Goal × experience defaults. Values and their sources are documented in docs/SCIENCE_POLICY.md. */
export interface Prescription { sets: number; repMin: number; repMax: number; rir: number; restCompound: number; restIsolation: number; weekly: [number, number] }
type Exp = Profile['experience'];

const P = (sets: number, repMin: number, repMax: number, rir: number, restCompound: number, restIsolation: number, lo: number, hi: number): Prescription => ({ sets, repMin, repMax, rir, restCompound, restIsolation, weekly: [lo, hi] });

export const PRESCRIPTIONS: Record<Goal, Record<Exp, Prescription>> = {
  hypertrophy: { beginner: P(2, 8, 12, 2, 120, 90, 4, 10), intermediate: P(3, 6, 12, 1, 150, 90, 8, 16), advanced: P(3, 5, 12, 1, 180, 120, 10, 20) },
  strength: { beginner: P(3, 5, 8, 3, 180, 120, 4, 10), intermediate: P(3, 3, 6, 2, 210, 120, 5, 12), advanced: P(3, 2, 5, 2, 240, 150, 5, 15) },
  endurance: { beginner: P(2, 15, 20, 3, 75, 60, 4, 10), intermediate: P(3, 15, 25, 2, 75, 60, 6, 14), advanced: P(3, 15, 30, 2, 75, 60, 6, 16) },
  performance: { beginner: P(2, 5, 8, 3, 150, 90, 4, 10), intermediate: P(3, 4, 6, 3, 180, 120, 5, 12), advanced: P(3, 3, 6, 3, 210, 120, 5, 12) },
  recomposition: { beginner: P(2, 8, 12, 2, 120, 90, 4, 10), intermediate: P(3, 6, 12, 1, 150, 90, 8, 14), advanced: P(3, 5, 12, 1, 180, 120, 8, 16) },
  health: { beginner: P(2, 8, 12, 3, 90, 60, 2, 8), intermediate: P(2, 8, 12, 2, 120, 75, 4, 10), advanced: P(2, 6, 12, 2, 120, 90, 4, 12) },
  mobility: { beginner: P(2, 10, 15, 3, 90, 60, 2, 8), intermediate: P(2, 8, 15, 3, 90, 60, 2, 8), advanced: P(3, 8, 15, 2, 90, 60, 2, 10) },
};

/** The administrator's published defaults. Held here so that every screen, rule and coach answer uses the same ones. */
let published: Partial<Principles> = {};
export const setPublished = (p: Partial<Principles>) => { published = p; };

/** Personal > per-exercise goal > per-muscle goal > ranked profile goal > catalog default. */
export function prescribe(profile: Pick<Profile, 'goals' | 'muscleGoals' | 'exerciseGoals' | 'experience' | 'principles'>, ex: Pick<Exercise, 'primary' | 'compound'>, exerciseId: string, catalog: Partial<Principles> = published): Prescription & { goal: Goal; personal: boolean } {
  const specific = profile.exerciseGoals[exerciseId] ?? profile.muscleGoals[ex.primary[0] as Muscle]?.[0];
  const goal = specific ?? profile.goals[0] ?? 'health';
  const base = PRESCRIPTIONS[goal][profile.experience];
  // Personal rep/intensity rules describe how the user likes to train for their main goal;
  // a muscle given a different goal on purpose follows that goal instead.
  const applies = !specific || specific === profile.goals[0];
  const own = applies ? profile.principles : { minHoursBetweenDirect: profile.principles.minHoursBetweenDirect };
  const o: Partial<Principles> = { ...(applies ? catalog : {}), ...own };
  let { repMin, repMax } = { repMin: o.repMin ?? base.repMin, repMax: o.repMax ?? base.repMax };
  // Without an explicit wish, isolation work is kept out of very heavy ranges (joint stress, coarse load jumps).
  if (!ex.compound && o.repMin === undefined && o.repMax === undefined && goal !== 'endurance') { repMin = Math.max(repMin, 8); repMax = Math.max(repMax, 12); }
  if (repMin > repMax) repMin = repMax;
  return { ...base, sets: o.workSets ?? base.sets, repMin, repMax, rir: o.rir ?? base.rir, goal, personal: applies && Object.keys(profile.principles).length > 0 };
}
