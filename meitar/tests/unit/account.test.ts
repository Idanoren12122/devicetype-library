import { beforeEach, describe, expect, it } from 'vitest';
import { type Exercise, type Prefs, type Profile, type ProgramItem } from '../../src/shared/model';
import { DEFAULT_PREFS } from '../../src/app/lib/app';
import { EXERCISES } from '../../src/shared/content/exercises';
import { openDb, put, setKv } from '../../src/app/lib/db';
import { inQuiet } from '../../src/app/lib/quiet';
import { plannedWakeups } from '../../src/app/lib/notify';
import { fitTo, represcribe, swapUnfit } from '../../src/app/screens/account/fit';
import { fromShared, toShared } from '../../src/app/screens/account/share';
import { compare } from '../../src/app/screens/account/conflictView';

let n = 0; const uid = () => `id-${++n}`;
const profile = (o: Partial<Profile> = {}): Profile => ({ name: '', birthDate: null, sex: 'unspecified', heightCm: null, experience: 'intermediate', goals: ['hypertrophy'], muscleGoals: {}, exerciseGoals: {}, daysPerWeek: 3, sessionMinutes: 60, preferredDays: [0, 1, 2, 3, 4, 5, 6], equipment: ['machine', 'cable', 'barbell', 'dumbbell', 'bench', 'bodyweight'], gymId: null, priorityMuscles: [], limitations: [], favorites: [], dislikes: [], activity: 'light', bodyGoal: 'track', diet: [], principles: {}, onboardedAt: 1, care: [], movement: { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null }, ...o });
const item = (exerciseId: string, o: Partial<ProgramItem> = {}): ProgramItem => ({ id: uid(), exerciseId, machineId: null, sets: 3, repMin: 6, repMax: 12, rir: 1, restSec: null, warmup: null, note: '', ...o });
const day = (...items: ProgramItem[]) => [{ id: uid(), name: 'A', items }];

describe('quiet hours in the plan', () => {
  const now = new Date(2026, 0, 5, 12, 0).getTime(); // local time
  const prefs = (o: Partial<Prefs> = {}): Prefs => ({ ...DEFAULT_PREFS, notify: { rest: true, workout: true, water: true, sleep: true, weekly: true }, notifyTimes: { ...DEFAULT_PREFS.notifyTimes, workout: '23:00', sleep: '06:30', water: ['13:00', '03:00'] }, quiet: { on: true, from: '22:30', to: '07:00' }, ...o });
  beforeEach(async () => { await openDb(`w${++n}`); await put('profile', 'profile', profile()); });
  it('plans nothing inside them', async () => {
    const p = prefs(); const list = await plannedWakeups(p, now); expect(list.length).toBeGreaterThan(0); expect(list.filter((w) => inQuiet(w.at, p.quiet))).toEqual([]); expect(new Set(list.map((w) => w.kind))).not.toContain('workout'); expect(list.some((w) => w.kind === 'water')).toBe(true);
  });
  it('lets the timer of a running rest through', async () => {
    const night = new Date(2026, 0, 5, 23, 30).getTime(); await setKv('rest', { endsAt: night + 90_000, pausedLeft: null, fired: false }); expect((await plannedWakeups(prefs(), night))[0]).toMatchObject({ kind: 'rest', at: night + 90_000 });
  });
  it('plans everything when they are off', async () => { expect((await plannedWakeups(prefs({ quiet: { on: false, from: '22:30', to: '07:00' } }), now)).some((w) => w.kind === 'workout')).toBe(true); });
});

describe('sharing', () => {
  const custom: Exercise = { ...EXERCISES[0]!, name: { he: 'שלי', en: 'Mine' }, alternatives: ['someone-elses', EXERCISES[1]!.id] };
  const source = { name: 'P', kind: 'custom' as const, days: day(item('mine', { note: 'secret', machineId: 'my-machine' }), item(EXERCISES[2]!.id)), rationale: [{ he: 'secret', en: 'secret' }] };
  it('sends structure and used custom exercises only', () => {
    const s = toShared(source, [{ ...custom, id: 'mine' }, { ...custom, id: 'unused' }], uid); expect(JSON.stringify(s)).not.toMatch(/secret|my-machine|unused|someone-elses/); expect(Object.keys(s.exercises)).toEqual(['mine']); expect(s.days[0]!.id).not.toBe(source.days[0]!.id);
  });
  it('copies into new ids that belong to the receiver', () => {
    const s = toShared(source, [{ ...custom, id: 'mine' }], uid); const c = fromShared(s, { kind: 'share', id: 'code', version: 1 }, EXERCISES, uid, 5); expect(c.program).toMatchObject({ active: false, origin: 'shared', source: { kind: 'share', id: 'code', version: 1 } }); expect(c.exercises).toHaveLength(1); expect(c.exercises[0]!.id).not.toBe('mine'); expect(c.program.days[0]!.items[0]!.exerciseId).toBe(c.exercises[0]!.id); expect(c.program.days[0]!.items[1]!.exerciseId).toBe(EXERCISES[2]!.id);
  });
});

describe('fitting a program to a person', () => {
  it('swaps only what cannot be done, for something that can', () => {
    const days = day(item('back-squat'), item('leg-extension')); const r = swapUnfit(days, profile({ equipment: ['machine', 'cable', 'bodyweight'] }), EXERCISES); expect(r.swaps).toHaveLength(1); const to = EXERCISES.find((e) => e.id === r.swaps[0]!.to)!; expect(to.equipment.every((q) => ['machine', 'cable', 'bodyweight'].includes(q))).toBe(true); expect(r.days[0]!.items[1]).toEqual(days[0]!.items[1]);
  });
  it('a goal change leaves the input untouched and reports every difference', () => {
    const days = day(item('barbell-bench-press'), item('leg-extension')); const copy = structuredClone(days); const r = represcribe(days, profile(), profile({ goals: ['strength'] }), EXERCISES); expect(days).toEqual(copy); expect(r.changes.length).toBeGreaterThan(0); expect(represcribe(days, profile(), profile({ sessionMinutes: 45 }), EXERCISES).changes).toEqual([]);
  });
  it('does nothing when neither option is on', () => { const days = day(item('back-squat')); expect(fitTo(days, profile({ equipment: [] }), EXERCISES, { equipment: false, goals: false })).toEqual({ days, swaps: [], changes: [] }); });
});

describe('two versions side by side', () => {
  it('shows only what differs, with number ranges that keep their order in Hebrew', () => {
    const p = (sets: number) => ({ name: 'P', kind: 'custom', active: true, days: day(item('leg-press', { sets })), revision: 1, origin: 'manual', rationale: [], createdAt: 1, source: null }); const v = compare('program', p(2), p(5), { ex: (id) => EXERCISES.find((e) => e.id === id) });
    expect(v.current).toHaveLength(1); expect(v.current[0]![1]).toContain('\u20662×6\u2060–\u206012\u2069'); expect(v.other[0]![1]).toContain('\u20665×6');
  });
});
