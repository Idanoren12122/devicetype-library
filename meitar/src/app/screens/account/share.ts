import type { Exercise, LibraryExercise, Program, ProgramDay, SharedProgram, WithId } from '../../../shared/model';
import { EXERCISES } from '../../../shared/content/exercises';

const BUILT_IN = new Set(EXERCISES.map((e) => e.id));
/** Built from an explicit list of fields, so nothing added to a program later can slip into a link. */
export function toShared(p: Pick<Program, 'name' | 'kind' | 'days'>, own: WithId<Exercise>[], uid: () => string): SharedProgram {
  const mine = new Map(own.map((e) => [e.id, e])); const used = new Set(p.days.flatMap((d) => d.items.map((i) => i.exerciseId)));
  const exercises: SharedProgram['exercises'] = {};
  for (const id of used) { const e = mine.get(id); if (e) { const { id: _, ...x } = e; exercises[id] = { ...x, alternatives: x.alternatives.filter((a) => BUILT_IN.has(a)) }; } }
  return { v: 1, name: p.name, kind: p.kind, exercises, days: p.days.map((d): ProgramDay => ({ id: uid(), name: d.name, items: d.items.map((i) => ({ id: uid(), exerciseId: i.exerciseId, machineId: null, sets: i.sets, repMin: i.repMin, repMax: i.repMax, rir: i.rir, restSec: i.restSec, warmup: i.warmup, note: '' })) })) };
}
/** An independent copy: new ids everywhere, and the sender's custom exercises become the receiver's own. */
export function fromShared(s: SharedProgram, source: Program['source'], library: LibraryExercise[], uid: () => string, now: number): { program: Program; exercises: { id: string; data: Exercise }[] } {
  const known = new Set(library.map((e) => e.id)); const ids = new Map<string, string>(); const exercises: { id: string; data: Exercise }[] = [];
  for (const [id, data] of Object.entries(s.exercises)) if (!known.has(id)) { const n = uid(); ids.set(id, n); exercises.push({ id: n, data }); }
  const days = s.days.map((d) => ({ ...d, id: uid(), items: d.items.map((i) => ({ ...i, id: uid(), exerciseId: ids.get(i.exerciseId) ?? i.exerciseId, machineId: null, note: '' })) }));
  return { program: { name: s.name, kind: s.kind, active: false, days, revision: 1, origin: source?.kind === 'template' ? 'template' : 'shared', rationale: [], createdAt: now, source }, exercises };
}
