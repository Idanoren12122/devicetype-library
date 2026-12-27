import type { Exercise, Muscle, Profile, ProgramItem } from '../model';
import { floorTo } from './util';

export interface WarmupSet { weight: number | null; reps: number; pct: number; restSec: number }
export interface WarmupInput {
  workWeight: number | null; exercise: Pick<Exercise, 'compound' | 'primary' | 'secondary' | 'stresses' | 'load'>;
  repMax: number; increment: number; warmedDirect: ReadonlySet<Muscle>; experience: Profile['experience'];
  /** The empty bar, when there is one: nothing can weigh less. */
  bar?: number;
  limitedAreas: ReadonlySet<string>; routine: ProgramItem['warmup'];
}

/** Smallest ramp that prepares without fatigue: heavier work and cold muscles earn more steps. */
export function planWarmup(i: WarmupInput): WarmupSet[] {
  let steps: [number, number][];
  if (i.routine) steps = i.routine.map((s) => [s.pct, s.reps]);
  else {
    const warm = i.exercise.primary.every((m) => i.warmedDirect.has(m));
    const heavy = i.repMax <= 8;
    if (warm) steps = heavy && i.exercise.compound ? [[0.6, 4], [0.8, 2]] : heavy ? [[0.65, 4]] : [];
    else if (i.exercise.compound) steps = heavy ? [[0.4, 8], [0.6, 5], [0.8, 2]] : [[0.4, 8], [0.7, 4]];
    else steps = heavy ? [[0.5, 8], [0.75, 3]] : [[0.5, 8]];
    if (!warm && heavy && i.exercise.compound && (i.workWeight ?? 0) >= 100 && i.experience !== 'beginner') steps.push([0.9, 1]);
    if (i.exercise.stresses.some((a) => i.limitedAreas.has(a)) && steps.length) steps.unshift([0.25, 12]);
  }
  const seen = new Set<number>(); const out: WarmupSet[] = [];
  for (const [pct, reps] of steps) {
    if (i.workWeight === null || i.exercise.load === 'bodyweight') { out.push({ weight: null, reps, pct, restSec: 45 }); continue; }
    const w = Math.max(i.bar ?? 0, floorTo(i.workWeight * pct, i.increment));
    if (w <= 0 || w >= i.workWeight || seen.has(w)) continue;
    seen.add(w); out.push({ weight: w, reps, pct: w === i.bar ? w / i.workWeight : pct, restSec: pct >= 0.8 ? 90 : 45 });
  }
  return i.exercise.load === 'bodyweight' ? out.slice(0, 1) : out;
}
