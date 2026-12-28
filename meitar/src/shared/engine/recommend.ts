import type { L10n, LibraryExercise, Muscle, NutritionTarget, Profile, Recommendation, Session, WithId } from '../model';
import { type Hypothesis, best, fractional, isPlateau, lastTrained, series, trend, volume } from './analytics';
import { prescribe } from './defaults';
import { adviseLoad } from './progression';
import { type Exposure, L, type SetRow, addDays, daysBetween, round1, toDate } from './util';
import type { TargetProposal } from './nutrition';
import { REFS } from '../content/refs';
import { byReps } from '../content/flags';
import { MUSCLE_NAMES as NAMES } from '../content/muscles';

type Rec = Recommendation; type New = Omit<Rec, 'status' | 'respondedAt' | 'outcome' | 'createdAt'>;
const base = (r: Partial<New> & Pick<New, 'kind' | 'key' | 'title' | 'reason'>): New => ({ data: [], sourceIds: [], certainty: 'moderate', alternatives: [], action: { type: 'none' }, baseline: null, ...r });
export const mint = (r: New, now: number): Rec => ({ ...r, status: 'open', respondedAt: null, outcome: null, createdAt: now });

export interface ExerciseHistory { ex: LibraryExercise; machineId: string | null; machineName: string | null; increment: number; hist: Exposure[] }
const label = (e: ExerciseHistory): L10n => L(`${e.ex.name.he}${e.machineName ? ` · ${e.machineName}` : ''}`, `${e.ex.name.en}${e.machineName ? ` · ${e.machineName}` : ''}`);

export function loadRecommendation(e: ExerciseHistory, plan: { sets: number; repMin: number; repMax: number }, today: string): New | null {
  const a = adviseLoad({ ...plan, history: e.hist, increment: e.increment, today, bodyweight: e.ex.load === 'bodyweight' }); const last = e.hist[0];
  if (a.action !== 'increase' || !last || a.weight === null || a.weight === 0) return null;
  const n = label(e); const from = best(last)?.weight ?? 0;
  return base({ kind: 'load_increase', key: `load:${e.ex.id}:${e.machineId ?? ''}:${last.sessionId}`, title: L(`${n.he}: ${a.weight} ק״ג בפעם הבאה`, `${n.en}: ${a.weight} kg next time`), reason: a.reason, sourceIds: REFS.progression, certainty: a.estimated ? 'low' : 'high',
    data: [{ label: L('אימון אחרון', 'Last session'), value: `${from} kg × ${last.sets.map((s) => s.reps).join(', ')}` }, { label: L('טווח', 'Range'), value: `${plan.repMin}–${plan.repMax}` }],
    alternatives: [L('להישאר במשקל ולהוסיף חזרה', 'Keep the load and add a rep')], baseline: { weight: from, repMin: plan.repMin, target: a.weight } });
}
/** From the day the best was first reached to the last workout. */
export function daysSinceBest(hist: Exposure[], reps = false): number {
  const v = series(hist, reps).pts; const top = Math.max(0, ...v.map((x) => x.y)); const first = v.find((x) => x.y * 1.005 >= top);
  return first && hist[0] ? daysBetween(first.date, hist[0].date) : 0;
}
export function plateauRecommendation(e: ExerciseHistory, why: Hypothesis[]): New | null {
  const reps = byReps(e.ex); if (!isPlateau(e.hist, reps)) return null; const n = label(e); const tr = trend(e.hist, reps); const since = daysSinceBest(e.hist, reps); const top = why.filter((h) => h.support === 'supported' && h.key !== 'noise');
  return base({ kind: 'plateau', key: `plateau:${e.ex.id}:${e.machineId ?? ''}`, title: L(`${n.he}: אין שיא חדש ${since} ימים`, `${n.en}: no new best in ${since} days`),
    reason: top.length ? L(`הסבר אפשרי שנתמך בנתונים: ${top.map((h) => h.title.he).join(', ')}.`, `Possible explanation supported by your data: ${top.map((h) => h.title.en).join(', ')}.`) : L('לא נמצא הסבר ברור בנתונים. ייתכן שזו תנודה רגילה, ולכן אין סיבה לשנות תוכנית כבר עכשיו.', 'Your data shows no clear explanation. It may be normal fluctuation, so there is no reason to change the plan yet.'),
    data: [{ label: L('אימונים להשוואה', 'Comparable sessions'), value: String(tr.n) }, { label: L('מגמה שבועית', 'Weekly trend'), value: `${tr.pctPerWeek ?? 0}%` }, ...why.filter((h) => h.support !== 'unknown').slice(0, 5).map((h) => ({ label: h.title, value: h.support === 'supported' ? '✓' : '–' }))],
    sourceIds: REFS.plateau, certainty: 'low', alternatives: [L('להמשיך עוד 2–3 אימונים בלי שינוי', 'Continue 2–3 more sessions unchanged'), L('להחליף תרגיל רק אם גם ההסברים האחרים נפסלו', 'Swap the exercise only once other explanations are ruled out')], baseline: { e1rm: best(e.hist[0]!)?.e1rm ?? 0 } });
}
export function gapRecommendations(p: Profile, sets: SetRow[], sessions: WithId<Session>[], lookup: (id: string) => LibraryExercise | undefined, planned: Set<Muscle>, now: number): New[] {
  const m = new Map(sessions.map((s) => [s.id, s])); const last = lastTrained(sets, m, lookup); const today = toDate(now); const recent = sessions.some((s) => daysBetween(s.date, today) <= 10); if (!recent) return []; // on a break, silence beats nagging
  return [...planned].flatMap((mu) => { const t = last[mu]; if (!t) return []; const d = Math.floor((now - t) / 86_400_000); if (d < 14) return [];
    return [base({ kind: 'muscle_gap', key: `gap:${mu}:${toDate(t)}`, title: L(`${NAMES[mu].he}: ${d} ימים בלי עבודה ישירה`, `${NAMES[mu].en}: ${d} days without direct work`), reason: L('השריר מופיע בתוכנית אבל לא אומן. האימון הבא שכולל אותו עדיין ממתין בתור.', 'It’s in your program but hasn’t been trained. The next workout that includes it is still in the queue.'), data: [{ label: L('אימון אחרון', 'Last trained'), value: toDate(t) }], sourceIds: REFS.frequency, certainty: p.experience === 'beginner' ? 'moderate' : 'low' })]; });
}
export function volumeRecommendations(p: Profile, sets: SetRow[], sessions: WithId<Session>[], lookup: (id: string) => LibraryExercise | undefined, today: string): New[] {
  const from = addDays(today, -28); const ids = new Set(sessions.filter((s) => s.date > from && s.date <= today).map((s) => s.id)); const first = sessions.reduce((a, s) => (s.date < a ? s.date : a), today);
  if (ids.size < 6 || daysBetween(first, today) < 28) return []; const v = volume(sets.filter((s) => ids.has(s.sessionId)), lookup);
  return p.priorityMuscles.flatMap((m) => { const wk = round1(fractional(v[m]) / 4); const [lo, hi] = prescribe(p, { primary: [m], compound: true }, '').weekly; if (wk >= lo) return [];
    return [base({ kind: 'volume', key: `vol:${m}:${today.slice(0, 7)}`, title: L(`${NAMES[m].he}: ${wk} סטים בשבוע`, `${NAMES[m].en}: ${wk} sets a week`), reason: L(`סימנת אותו בעדיפות. הטווח שבו המחקרים מראים בממוצע יותר צמיחה הוא ${lo}–${hi} סטים. גם פחות עובד, רק לאט יותר.`, `You prioritised it. Studies show more growth on average at ${lo}–${hi} sets. Fewer still works, just more slowly.`), data: [{ label: L('ממוצע 4 שבועות', '4-week average'), value: `${wk}` }, { label: L('ישיר / עקיף', 'Direct / indirect'), value: `${v[m].direct} / ${v[m].indirect}` }], sourceIds: REFS.volume, certainty: 'moderate', alternatives: [L('להשאיר נפח נמוך ולהתמקד בעצימות', 'Keep volume low and focus on intensity')] })]; });
}
export const targetRecommendation = (r: TargetProposal, current: NutritionTarget): New => base({ kind: 'nutrition_target', key: `target:${r.target.from}`, title: L(`יעד קלורי: ${current.macros.kcal} ← ${r.target.macros.kcal}`, `Calorie target: ${current.macros.kcal} → ${r.target.macros.kcal}`), reason: r.reason, data: [{ label: L('הוצאה משוערת', 'Estimated expenditure'), value: `${r.expenditure.kcal} kcal` }, { label: L('ימי תיעוד', 'Logged days'), value: String(r.expenditure.loggedDays) }], sourceIds: REFS.energy, certainty: 'moderate', alternatives: [L('להשאיר את היעד עוד שבועיים', 'Keep the target for two more weeks')], action: { type: 'set_target', target: r.target }, baseline: { kcal: current.macros.kcal } });

/** Weeks of data say the target may be off; the questions that decide are asked on the targets screen. */
export const targetCheckRecommendation = (text: L10n, today: string): New => base({ kind: 'nutrition_target', key: `target-check:${today.slice(0, 7)}`, title: L('כדאי לבדוק את יעד האכילה', 'Your eating target is worth a check'), reason: text, sourceIds: REFS.energy, certainty: 'moderate' });

/** Looks back at accepted suggestions once enough comparable sessions exist. */
export function judge(r: Rec, hist: Exposure[], now: number): Rec['outcome'] {
  if (r.status !== 'accepted' || r.outcome || !r.respondedAt || !r.baseline) return null; const after = hist.filter((e) => e.at > r.respondedAt!);
  if (r.kind === 'load_increase') { const tried = after.find((e) => e.sets.some((s) => (s.weight ?? 0) >= (r.baseline!.target ?? Infinity))); if (!tried) return null; const reps = tried.sets.filter((s) => (s.weight ?? 0) >= r.baseline!.target!).map((s) => s.reps); const ok = Math.min(...reps) >= r.baseline.repMin!; return { at: now, verdict: ok ? 'helped' : 'worse', note: ok ? L(`${reps.join('/')} במשקל החדש, בתוך הטווח.`, `${reps.join('/')} at the new load, inside the range.`) : L(`${reps.join('/')} במשקל החדש, מתחת לטווח.`, `${reps.join('/')} at the new load, below the range.`) }; }
  if (r.kind === 'plateau' && after.length >= 4) { const b = Math.max(...after.map((e) => best(e)?.e1rm ?? 0)); const d = b / (r.baseline.e1rm || b) - 1; return { at: now, verdict: d > 0.015 ? 'helped' : d < -0.03 ? 'worse' : 'no_change', note: L(`שינוי של ${round1(d * 100)}% ב-${after.length} אימונים.`, `${round1(d * 100)}% change over ${after.length} sessions.`) }; }
  return null;
}
