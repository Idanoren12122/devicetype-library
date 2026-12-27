import type { LibraryExercise, Principles, Profile, ProgramDay, ProgramItem } from '../../../shared/model';
import { adaptProgram, affects, alternativesFor, type ItemChange, usable } from '../../../shared/engine/planner';

export interface Swap { itemId: string; from: string; to: string | null }
export interface Fit { days: ProgramDay[]; swaps: Swap[]; changes: ItemChange[] }
const unfit = (e: LibraryExercise, p: Profile) => !usable(e, new Set(p.equipment)) || p.dislikes.includes(e.id) || p.limitations.some((l) => l.severity === 'significant' && affects(l, e));

/** Replaces exercises this person can't or won't do with the closest one they can. With `was`, only those that a profile change has just ruled out. */
export function swapUnfit(days: ProgramDay[], p: Profile, library: LibraryExercise[], was?: Profile): Pick<Fit, 'days' | 'swaps'> {
  const lib = new Map(library.map((e) => [e.id, e])); const swaps: Swap[] = [];
  const out = days.map((d) => {
    const used = new Set(d.items.map((i) => i.exerciseId));
    return { ...d, items: d.items.map((i): ProgramItem => {
      const e = lib.get(i.exerciseId); if (!e || !unfit(e, p) || (was && unfit(e, was))) return i;
      const to = alternativesFor(e.id, p, library, 40).find((x) => !unfit(x, p) && !used.has(x.id));
      swaps.push({ itemId: i.id, from: e.id, to: to?.id ?? null }); if (!to) return i;
      used.add(to.id); return { ...i, exerciseId: to.id, machineId: null, note: '' };
    }) };
  });
  return { days: out, swaps };
}
/** Re-prescribes only what this profile change touches, so sets and reps the user edited by hand stay as they are. */
export function represcribe(days: ProgramDay[], was: Profile, now: Profile, library: LibraryExercise[], catalog?: Partial<Principles>): Pick<Fit, 'days' | 'changes'> {
  const a = adaptProgram(days, was, library, catalog).days, b = adaptProgram(days, now, library, catalog).days; const rx = (i: ProgramItem) => `${i.sets}×${i.repMin}–${i.repMax} · RIR ${i.rir}`; const changes: ItemChange[] = [];
  const out = days.map((d, x) => ({ ...d, items: d.items.map((i, y) => { const from = a[x]!.items[y]!, to = b[x]!.items[y]!; if (rx(from) === rx(to) || rx(to) === rx(i)) return i; changes.push({ exerciseId: i.exerciseId, before: rx(i), after: rx(to) }); return to; }) }));
  return { days: out, changes };
}
/** For a program that came from someone else. */
export function fitTo(days: ProgramDay[], p: Profile, library: LibraryExercise[], opt: { equipment: boolean; goals: boolean }, catalog?: Partial<Principles>): Fit {
  const s = opt.equipment ? swapUnfit(days, p, library) : { days, swaps: [] }; const g = opt.goals ? adaptProgram(s.days, p, library, catalog) : { days: s.days, changes: [] };
  return { days: g.days, swaps: s.swaps, changes: g.changes };
}
