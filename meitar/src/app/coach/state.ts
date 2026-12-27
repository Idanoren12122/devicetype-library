import type { Exercise, LibraryExercise, Muscle, Profile, Program, ProgramDay, SessionItem, WithId } from '../../shared/model';
import type { SetSpec } from '../../shared/engine/parse';
import { type SetRow, type WorkSet, pairSets } from '../../shared/engine/util';
import type { AppCtx } from '../lib/app';
import { byB, get, getKv } from '../lib/db';
import { t, tl, unitName, w, wNum } from '../lib/i18n';
import { type Active, type Focus, activeProgram, activeSession, upNext } from '../lib/training';

/** What the coach may know about the app at the moment a message is handled. */
export interface Env extends Pick<AppCtx, 'prefs' | 'library' | 'ex' | 'aliases' | 'catalog'> { profile: WithId<Profile>; conv: string }
export interface Live { session: Active; sets: SetRow[]; done: (itemId: string) => WorkSet[]; last: SetRow | null; /** The exercise last opened on the workout screen. */ focus: Focus | null }
export async function live(): Promise<Live | null> {
  const session = await activeSession(); if (!session) return null; const sets = ((await byB('set', session.id)) as SetRow[]).sort((a, b) => a.order - b.order);
  // Half a left/right pair is not a finished set.
  return { session, sets, done: (id) => pairSets(sets.filter((s) => s.itemId === id)).filter((p) => !p.oneSided), last: [...sets].sort((a, b) => b.at - a.at || b.order - a.order)[0] ?? null, focus: await getKv<Focus>('focus').then((f) => (f?.session === session.id ? f : null)) };
}
export const openItem = (l: Live, after?: string) => { const i = l.session.items; const n = after ? i.findIndex((x) => x.id === after) + 1 : 0; return [...i.slice(n), ...i.slice(0, n)].find((x) => !x.skipped && l.done(x.id).length < x.sets) ?? null; };
/** The exercise in hand: the one opened on screen since the last set, else the one with the latest set while sets remain, else the next open one. */
export function currentItem(l: Live): SessionItem | null {
  const f = l.focus && l.focus.at > (l.last?.at ?? 0) ? l.session.items.find((x) => x.id === l.focus!.item) : undefined; if (f && !f.skipped && l.done(f.id).length < f.sets) return f;
  const i = l.last && l.session.items.find((x) => x.id === l.last!.itemId); return i && !i.skipped && l.done(i.id).length < i.sets ? i : openItem(l, i?.id); }
export async function planned(): Promise<{ program: WithId<Program>; day: ProgramDay } | null> { const program = await activeProgram(); return program ? { program, day: await upNext(program) } : null; }

export const exName = (e: Exercise | undefined) => (e ? tl(e.name) : t('תרגיל שנמחק', 'Deleted exercise'));
export const machineName = async (id: string | null) => (id ? ((await get('machine', id))?.name ?? null) : null);
/** "יד קדמית" can mean any biceps exercise of this workout, so every match is returned. */
export function findItems(items: SessionItem[], want: { ids: string[]; muscles: Muscle[] }, ex: Env['ex']): SessionItem[] {
  const direct = items.filter((i) => want.ids.includes(i.exerciseId)); if (!want.muscles.length) return direct;
  const by = items.filter((i) => { const m = ex(i.exerciseId)?.primary[0]; return !!m && want.muscles.includes(m); }); return by.length ? by : direct;
}
export const byMuscle = (lib: LibraryExercise[], muscles: Muscle[]) => lib.filter((e) => e.pattern !== 'mobility' && muscles.includes(e.primary[0]!));

export const repsText = (s: Pick<SetSpec, 'reps' | 'repsMax' | 'partials'>) => `${s.reps}${s.repsMax ? `–${s.repsMax}` : ''}${s.partials ? t(` + ${s.partials === 1 ? 'חלקית' : `${s.partials} חלקיות`}`, ` + ${s.partials} partial`) : ''}`;
type Loaded = Pick<SetRow, 'weight' | 'load' | 'certainty'>;
export const loadText = (s: Loaded) => (s.weight === null ? t('משקל לא ידוע', 'unknown load') : s.load === 'bodyweight' ? (s.weight ? t(`גוף + ${w(s.weight)}`, `BW + ${w(s.weight)}`) : t('משקל גוף', 'bodyweight')) : `${s.certainty === 'estimated' ? t('כ־', '~') : ''}${w(s.weight)}`);
export const setText = (s: Loaded & Pick<SetRow, 'reps' | 'repsMax' | 'partials' | 'side'>) => `${loadText(s)} × ${repsText(s)}${s.side === 'left' ? t(' (שמאל)', ' (left)') : s.side === 'right' ? t(' (ימין)', ' (right)') : ''}`;
export const doubt = (c: SetRow['certainty'], weight: number | null) => (c === 'estimated' ? t('משקל משוער', 'estimated load') : c === 'unverified' ? (weight === null ? t('המשקל לא נרשם', 'load not recorded') : t('המשקל לא אומת', 'load not verified')) : null);
/** Rows of one exposure, grouped by load, with a pair of sides shown once. */
export function exposureText(rows: SetRow[]): string {
  const sides = rows.some((r) => r.side !== 'both'); const groups: { k: string; l: string; r: string[] }[] = [];
  const list = sides ? pairSets(rows).map((p) => { const own = rows.filter((r) => p.ids.includes(r.id)); return { row: own[0]!, text: own.length > 1 ? (own[0]!.reps === own[1]!.reps ? t(`${repsText(own[0]!)} לכל צד`, `${repsText(own[0]!)} each side`) : own.map((r) => `${repsText(r)} ${r.side === 'left' ? t('שמאל', 'left') : t('ימין', 'right')}`).join(' / ')) : setSide(own[0]!) }; }) : rows.map((row) => ({ row, text: repsText(row) }));
  for (const { row, text } of list) { const l = loadText(row) + (row.load === 'perSide' && row.weight !== null ? t(' לכל צד', ' per side') : ''); const g = groups.at(-1); if (g?.k === l) g.r.push(text); else groups.push({ k: l, l, r: [text] }); }
  return groups.map((g) => `${g.l} × ${g.r.join(', ')}`).join(' · ');
}
const setSide = (r: SetRow) => `${repsText(r)}${r.side === 'left' ? t(' שמאל', ' left') : r.side === 'right' ? t(' ימין', ' right') : ''}`;
export { unitName, wNum };
