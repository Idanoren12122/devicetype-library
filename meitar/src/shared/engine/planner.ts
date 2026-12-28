import { type Equipment, type L10n, type LibraryExercise, type Muscle, type Pattern, type Principles, type Profile, type Program, type ProgramDay, type ProgramItem } from '../model';
import { isLater } from '../content/flags';
import { prescribe } from './defaults';
import { alternates, orderDay } from './order';
import { L } from './util';

/** How the week is divided. `auto` picks by days, experience and goal. */
export const SPLITS = ['auto', 'full_body', 'upper_lower', 'ppl'] as const;
export type Split = (typeof SPLITS)[number];
export interface PlanDeps { split?: Split; library: LibraryExercise[]; catalog?: Partial<Principles>; uid: () => string; now: number }
interface Slot { patterns: Pattern[]; muscles: Muscle[]; must?: boolean; prefer?: string }

const S = (patterns: Pattern[], muscles: Muscle[], must = false): Slot => ({ patterns, muscles, must });
const SLOTS = {
  inclinePress: S(['incline_press', 'horizontal_press'], ['chest_upper', 'chest'], true),
  press: S(['horizontal_press', 'incline_press'], ['chest'], true),
  fly: S(['fly'], ['chest']),
  pulldown: S(['vertical_pull'], ['lats'], true),
  row: S(['horizontal_pull'], ['upper_back', 'lats'], true),
  row2: S(['horizontal_pull'], ['upper_back']),
  shoulderPress: S(['vertical_press'], ['front_delts', 'side_delts']),
  lateral: S(['lateral_raise'], ['side_delts']),
  rear: S(['rear_delt'], ['rear_delts']),
  curl: S(['elbow_flexion'], ['biceps']),
  curl2: S(['elbow_flexion'], ['biceps']),
  triceps: S(['elbow_extension'], ['triceps']),
  triceps2: S(['elbow_extension'], ['triceps']),
  squat: S(['squat'], ['quads'], true),
  hinge: S(['hinge', 'hip_extension'], ['hamstrings', 'glutes'], true),
  legCurl: S(['knee_flexion'], ['hamstrings']),
  legExt: S(['knee_extension'], ['quads']),
  lunge: S(['lunge'], ['quads', 'glutes']),
  calf: S(['calf_raise'], ['calves']),
  add: S(['hip_adduction'], ['adductors']),
  abd: S(['hip_abduction'], ['abductors']),
  abs: S(['trunk_flexion', 'trunk_rotation'], ['abs']),
  back: S(['trunk_extension'], ['lower_back']),
  mobility: S(['mobility'], ['calves']),
} satisfies Record<string, Slot>;
type SlotKey = keyof typeof SLOTS;

const FULL: SlotKey[][] = [
  ['squat', 'inclinePress', 'pulldown', 'legCurl', 'row', 'lateral', 'curl', 'triceps', 'fly', 'calf', 'abs', 'rear'],
  ['hinge', 'press', 'row', 'legExt', 'pulldown', 'rear', 'triceps', 'curl', 'lateral', 'calf', 'back', 'fly'],
  ['squat', 'inclinePress', 'row', 'legCurl', 'fly', 'pulldown', 'lateral', 'curl', 'triceps', 'calf', 'abs', 'add'],
];
const UPPER: SlotKey[][] = [
  ['inclinePress', 'pulldown', 'fly', 'row', 'lateral', 'curl', 'triceps', 'row2', 'curl2', 'rear'],
  ['press', 'row', 'pulldown', 'fly', 'lateral', 'triceps', 'curl', 'rear', 'triceps2', 'shoulderPress'],
];
const LOWER: SlotKey[][] = [
  ['squat', 'legCurl', 'legExt', 'calf', 'hinge', 'add', 'abs', 'abd', 'back'],
  ['hinge', 'legExt', 'legCurl', 'calf', 'lunge', 'abd', 'back', 'add', 'abs'],
];
const PUSH: SlotKey[] = ['inclinePress', 'fly', 'lateral', 'triceps', 'press', 'triceps2', 'shoulderPress'];
const PULL: SlotKey[] = ['pulldown', 'row', 'rear', 'curl', 'row2', 'curl2', 'back'];

const D = { full: L('כל הגוף', 'Full body'), upper: L('פלג עליון', 'Upper'), lower: L('פלג תחתון', 'Lower'), push: L('דחיפה', 'Push'), pull: L('משיכה', 'Pull'), legs: L('רגליים', 'Legs') };

function split(p: Profile, want: Split = 'auto'): { kind: Program['kind']; name: L10n; days: { name: L10n; slots: SlotKey[] }[]; why: L10n } {
  const n = Math.min(6, p.daysPerWeek); const letter = (i: number) => String.fromCharCode(65 + i);
  const day = (b: L10n, i: number, slots: SlotKey[]) => ({ name: L(`${b.he} ${'אבגדהו'[i]}`, `${b.en} ${letter(i)}`), slots });
  const queue = L('זה סבב ולא לוח שנה: כל אימון מתחיל מהמקום שבו הקודם נעצר.', 'It is a rotation, not a calendar: each workout picks up where the last one stopped.');
  if (want === 'full_body') return { kind: 'full_body', name: D.full, days: FULL.slice(0, Math.min(3, Math.max(n, 2))).map((s, i) => day(D.full, i, s)),
    why: n >= 4 ? L(`כל הגוף בכל אימון, לפי בחירתך. ב-${n} אימונים בשבוע חלק מהשרירים יעבדו גם בימים צמודים, אז כדאי לפזר ימי מנוחה.`, `Full body every time, as you chose. At ${n} sessions a week some muscles work on back-to-back days, so spread the rest days.`) : L(`כל הגוף בכל אימון, לפי בחירתך. ${queue.he}`, `Full body every time, as you chose. ${queue.en}`) };
  if (n <= 2 && want === 'auto' || (want === 'auto' && n === 3 && (p.experience === 'beginner' || p.goals[0] === 'health')))
    return { kind: 'full_body', name: D.full, days: FULL.slice(0, Math.max(n, 2)).map((s, i) => day(D.full, i, s)),
      why: n <= 2 ? L('עם עד שני אימונים בשבוע, כל הגוף בכל אימון נותן לכל שריר תדירות סבירה.', 'With up to two sessions a week, full-body training gives every muscle a reasonable frequency.') : L('שלושה אימוני כל הגוף: תרגול תכוף של אותן תנועות ונפח מתון בכל אימון.', 'Three full-body sessions: frequent practice and moderate per-session volume.') };
  if (n === 3 && want === 'auto') return { kind: 'custom', name: L('עליון / תחתון / כל הגוף', 'Upper / Lower / Full'), days: [{ name: D.upper, slots: UPPER[0]! }, { name: D.lower, slots: LOWER[0]! }, { name: D.full, slots: ['press', 'row', 'hinge', 'pulldown', 'legExt', 'lateral', 'triceps', 'curl', 'rear', 'calf'] }],
    why: L('שלושה אימונים: כל שריר פעמיים בשבוע בלי אימונים ארוכים מדי.', 'Three sessions: each muscle twice a week without overlong workouts.') };
  const ul = [day(D.upper, 0, UPPER[0]!), day(D.lower, 0, LOWER[0]!), day(D.upper, 1, UPPER[1]!), day(D.lower, 1, LOWER[1]!)];
  if (want === 'upper_lower') return { kind: 'upper_lower', name: L('עליון / תחתון', 'Upper / Lower'), days: n <= 2 ? ul.slice(0, 2) : ul,
    why: n <= 2 ? L('פעם עליון, פעם תחתון, לפי בחירתך. עם שני אימונים בשבוע כל שריר מקבל אימון ישיר אחד בשבוע.', 'Upper, then lower, as you chose. With two sessions a week each muscle gets one direct session a week.') : L(`עליון ותחתון לסירוגין, לפי בחירתך. ${queue.he}`, `Alternating upper and lower, as you chose. ${queue.en}`) };
  if (n === 4 && want === 'auto') return { kind: 'upper_lower', name: L('עליון / תחתון', 'Upper / Lower'), days: ul, why: L('ארבעה אימונים: עליון ותחתון לסירוגין, עם לפחות 48 שעות בין אימונים לאותו שריר.', 'Four sessions: alternating upper and lower, with at least 48 hours between direct work for a muscle.') };
  const ppl = [{ name: D.push, slots: PUSH }, { name: D.pull, slots: PULL }, { name: D.legs, slots: LOWER[0]! }];
  if (want === 'ppl' && n < 6) return { kind: 'ppl', name: L('דחיפה / משיכה / רגליים', 'Push / Pull / Legs'), days: ppl,
    why: n <= 3 ? L('דחיפה, משיכה, רגליים, לפי בחירתך. בקצב הזה כל שריר מקבל אימון ישיר אחד בשבוע או פחות.', 'Push, pull, legs, as you chose. At this pace each muscle gets one direct session a week or less.') : L(`דחיפה, משיכה, רגליים, לפי בחירתך. ${queue.he}`, `Push, pull, legs, as you chose. ${queue.en}`) };
  if (n === 5) return { kind: 'custom', name: L('עליון / תחתון + דחיפה / משיכה / רגליים', 'Upper / Lower + PPL'), days: [{ name: D.upper, slots: UPPER[0]! }, { name: D.lower, slots: LOWER[1]! }, ...ppl], why: L('חמישה אימונים: כל שריר מקבל שתי חשיפות.', 'Five sessions: every muscle gets two exposures.') };
  return { kind: 'ppl', name: L('דחיפה / משיכה / רגליים', 'Push / Pull / Legs'), days: [...ppl.map((d, i) => ({ name: L(`${d.name.he} א`, `${d.name.en} A`), slots: d.slots, i })), { name: L('דחיפה ב', 'Push B'), slots: ['press', 'shoulderPress', 'fly', 'lateral', 'triceps', 'triceps2'] as SlotKey[] }, { name: L('משיכה ב', 'Pull B'), slots: ['row', 'pulldown', 'rear', 'row2', 'curl', 'curl2'] as SlotKey[] }, { name: L('רגליים ב', 'Legs B'), slots: LOWER[1]! }].map(({ name, slots }) => ({ name, slots })), why: L('שישה אימונים: כל חלוקה פעמיים בשבוע.', 'Six sessions: each split twice a week.') };
}

export const usable = (ex: LibraryExercise, eq: ReadonlySet<Equipment>) => ex.equipment.every((e) => e === 'bodyweight' || eq.has(e));

/** Limited ankle range (without pain) doesn't rule out calf work, which trains that very range. */
export const affects = (l: Profile['limitations'][number], ex: LibraryExercise) => ex.stresses.includes(l.area) && !(l.area === 'ankle' && l.kind === 'range' && ex.pattern === 'calf_raise');

export function scoreExercise(ex: LibraryExercise, p: Profile, slot: { muscles: Muscle[]; patterns: Pattern[] }, used: ReadonlyMap<string, number>): number {
  let s = 0;
  if (p.dislikes.includes(ex.id)) return -Infinity;
  for (const l of p.limitations) if (affects(l, ex)) s -= l.severity === 'significant' ? 60 : 15;
  if (p.favorites.includes(ex.id)) s += 40;
  s += ex.primary[0] === slot.muscles[0] ? 20 : ex.primary.some((m) => slot.muscles.includes(m)) ? 12 : -20;
  s += (slot.patterns.length - slot.patterns.indexOf(ex.pattern)) * 3;
  const goal = p.muscleGoals[ex.primary[0]!]?.[0] ?? p.goals[0];
  if (goal === 'strength' || goal === 'performance') s += ex.equipment.includes('barbell') ? 10 : 0;
  else s += ex.stability * 2;
  if (p.experience === 'beginner') s += ex.stability * 1.5 - (isLater(ex.id) && !p.favorites.includes(ex.id) ? 30 : 0);
  s -= (used.get(ex.id) ?? 0) * 9;
  return s;
}

/** Same movement first, then same muscle; respects gear, dislikes and limitations. A loaded exercise is not answered with push-ups while something loadable fits. */
export function alternativesFor(id: string, p: Profile, library: LibraryExercise[], limit = 8): LibraryExercise[] {
  const ex = library.find((e) => e.id === id); if (!ex) return [];
  const eq = new Set(p.equipment);
  return library.filter((e) => e.id !== id && e.primary.some((m) => ex.primary.includes(m)))
    .map((e) => ({ e, s: scoreExercise(e, p, { muscles: ex.primary, patterns: [ex.pattern] }, new Map()) + (e.pattern === ex.pattern ? 25 : 0) + (ex.alternatives.includes(e.id) ? 10 : 0) - (usable(e, eq) ? 0 : 50) - (ex.load !== 'bodyweight' && e.load === 'bodyweight' ? 30 : 0) }))
    .filter((x) => x.s > -Infinity).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.e);
}

export const itemMinutes = (i: Pick<ProgramItem, 'sets' | 'repMax'>, rest: number, compound: boolean) => (compound ? 4 : 2) + (i.sets * (i.repMax * 4 + 10) + i.sets * rest) / 60;

export function generateProgram(p: Profile, deps: PlanDeps): Program {
  const lib = deps.library; const eq = new Set(p.equipment); const plan = split(p, deps.split); const why: L10n[] = [plan.why];
  const priority = new Set(p.priorityMuscles); const used = new Map<string, number>(); const avoided = new Set<string>();
  const significant = p.limitations.filter((l) => l.severity === 'significant');
  const wantsMobility = p.goals.includes('mobility') || Object.values(p.muscleGoals).some((g) => g?.includes('mobility')) || p.limitations.some((l) => l.area === 'ankle' && l.kind === 'range');

  type Pick = { item: ProgramItem; ex: LibraryExercise; pri: boolean; min: number };
  const make = (top: LibraryExercise, pri: boolean): Pick => {
    const rx = prescribe(p, top, top.id, deps.catalog);
    const item: ProgramItem = { id: deps.uid(), exerciseId: top.id, machineId: null, sets: rx.sets, repMin: rx.repMin, repMax: rx.repMax, rir: rx.rir, restSec: null, warmup: null, note: '' };
    return { item, ex: top, pri, min: itemMinutes(item, top.compound ? rx.restCompound : rx.restIsolation, top.compound) };
  };
  const rankFor = (slot: Slot, here: Pick[]) => lib.filter((e) => slot.patterns.includes(e.pattern) && usable(e, eq) && !here.some((x) => x.ex.id === e.id))
    .map((e) => ({ e, s: scoreExercise(e, p, slot, used) })).filter((x) => x.s > -Infinity).sort((a, b) => b.s - a.s || a.e.id.localeCompare(b.e.id));

  const chosen = plan.days.map((d) => {
    // Priority muscles move up the queue so they survive the time budget.
    const isPri = (k: SlotKey) => (SLOTS[k] as Slot).muscles.some((m) => priority.has(m));
    const queue = [...d.slots.filter((k) => (SLOTS[k] as Slot).must), ...d.slots.filter((k) => !(SLOTS[k] as Slot).must && isPri(k)), ...d.slots.filter((k) => !(SLOTS[k] as Slot).must && !isPri(k))];
    const picked: Pick[] = []; let minutes = 5;
    for (const key of queue) {
      const slot = SLOTS[key] as Slot;
      const ranked = rankFor(slot, picked);
      const blocked = ranked[0] && significant.some((l) => affects(l, ranked[0]!.e));
      for (const r of ranked) if (significant.some((l) => affects(l, r.e))) avoided.add(r.e.id);
      const top = ranked[0]?.e; if (!top || blocked) continue;
      const next = make(top, isPri(key));
      if (minutes + next.min > p.sessionMinutes && picked.length >= 3) continue;
      minutes += next.min; used.set(top.id, (used.get(top.id) ?? 0) + 1); picked.push(next);
    }
    return { d, picked };
  });

  // Short sessions can end before a weak point gets its turn. It then takes the place of work for muscles that another
  // exercise of the week already trains directly, isolation before compound, so no muscle is left out and no time is added.
  for (const m of priority) {
    const trains = (x: Pick) => x.ex.primary.includes(m);
    if (chosen.some((c) => c.picked.some(trains))) continue;
    const options = chosen.flatMap(({ d, picked }) => {
      const slot = d.slots.map((k) => SLOTS[k] as Slot).find((x) => x.muscles.includes(m)); if (!slot) return [];
      const best = rankFor(slot, picked).find((r) => r.e.primary.includes(m) && !significant.some((l) => affects(l, r.e))); if (!best) return [];
      const spare = picked.filter((x) => !x.pri && x.ex.primary.every((y) => chosen.some((c) => c.picked.some((o) => o !== x && o.ex.primary.includes(y)))));
      return spare.map((out) => ({ picked, out, into: best.e }));
    }).sort((a, b) => Number(a.out.ex.compound) - Number(b.out.ex.compound) || b.out.min - a.out.min);
    const swap = options[0]; if (swap) swap.picked.splice(swap.picked.indexOf(swap.out), 1, make(swap.into, true));
  }

  const compoundFirst = p.principles.compoundFirst ?? deps.catalog?.compoundFirst ?? true; let takesTurns = false;
  const days: ProgramDay[] = chosen.map(({ d, picked }) => {
    const rank = (x: (typeof picked)[number]) => (compoundFirst && !x.ex.compound ? 10 : 0) - (x.pri ? 4 : 0) + (x.ex.pattern.startsWith('trunk') ? 5 : 0);
    const sorted = picked.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map((o) => o.x);
    if (alternates(sorted.map((x) => x.ex), priority)) takesTurns = true;
    const items = orderDay(sorted, (x) => x.ex, { priority, compoundFirst }).map((x) => x.item);
    if (wantsMobility && (d.slots.includes('calf') || d.slots.includes('squat'))) {
      const mob = lib.find((e) => e.id === 'knee-to-wall-ankle-mobilization');
      if (mob && !p.dislikes.includes(mob.id)) items.unshift({ id: deps.uid(), exerciseId: mob.id, machineId: null, sets: 2, repMin: 10, repMax: 15, rir: 4, restSec: 45, warmup: [], note: '' });
    }
    return { id: deps.uid(), name: `${d.name.he}|${d.name.en}`, items };
  });

  const main = prescribe(p, { primary: ['quads'], compound: true }, '', deps.catalog);
  why.push(main.personal
    ? L(`${main.sets} סטים של ${main.repMin}–${main.repMax} חזרות, לפי ההעדפות שהגדרת.`, `${main.sets} sets of ${main.repMin}–${main.repMax}, following the preferences you set.`)
    : L(`${main.sets} סטים של ${main.repMin}–${main.repMax} חזרות בתרגילים המורכבים, בהתאם למטרה ולניסיון.`, `${main.sets} sets of ${main.repMin}–${main.repMax} on compounds, matched to your goal and experience.`));
  why.push(main.rir === 0 ? L('סטי העבודה עד כשל טכני: עוצרים כשהטכניקה נשברת, לא אחריה.', 'Work sets go to technical failure: stop when form breaks, not after.') : L(`עוצרים כ-${main.rir} חזרות לפני כשל.`, `Stop about ${main.rir} reps before failure.`));
  if (priority.size) why.push(L('שרירים שסימנת בעדיפות מופיעים מוקדם יותר ונשמרים גם כשהזמן קצר.', 'Muscles you prioritised come earlier and are kept when time is short.'));
  if (takesTurns) why.push(L('באימוני פלג עליון וכל הגוף מתחילים בחזה ובגב לסירוגין, כדי שכל אחד ינוח בזמן שהשני עובד. אפשר לשנות את הסדר בכל רגע.', 'Upper and full-body days open with chest and back taking turns, so one rests while the other works. The order is yours to change.'));
  if (avoided.size) why.push(L(`${avoided.size} תרגילים הוצאו מהבחירה בגלל המגבלות שציינת.`, `${avoided.size} exercises were ruled out because of the limitations you listed.`));
  if (wantsMobility) why.push(L('נוספה עבודת ניידות קצרה לקרסול לפני אימוני רגליים.', 'Short ankle mobility work was added before leg training.'));
  if (p.daysPerWeek > 6) why.push(L('נבנו שישה אימונים ויום מנוחה אחד.', 'Six sessions were built, leaving one rest day.'));
  return { name: `${plan.name.he}|${plan.name.en}`, kind: plan.kind, active: true, days, revision: 1, origin: 'generated', source: null, rationale: why, createdAt: deps.now };
}

/** Program/day names may be `he|en`; user-typed names have no bar. */
export const localName = (name: string, lang: 'he' | 'en') => { const [a, b] = name.split('|'); return lang === 'en' ? (b ?? a!) : a!; };

export interface ItemChange { exerciseId: string; before: string; after: string }
/** Re-prescribes an existing program for changed goals, keeping its exercises. */
export function adaptProgram(days: ProgramDay[], p: Profile, library: LibraryExercise[], catalog?: Partial<Principles>): { days: ProgramDay[]; changes: ItemChange[] } {
  const changes: ItemChange[] = []; const f = (i: ProgramItem) => `${i.sets}×${i.repMin}–${i.repMax} · RIR ${i.rir}`;
  const out = days.map((d) => ({ ...d, items: d.items.map((i) => {
    const ex = library.find((e) => e.id === i.exerciseId); if (!ex || ex.pattern === 'mobility') return i;
    const rx = prescribe(p, ex, ex.id, catalog); const n = { ...i, sets: rx.sets, repMin: rx.repMin, repMax: rx.repMax, rir: rx.rir };
    if (f(n) !== f(i)) changes.push({ exerciseId: ex.id, before: f(i), after: f(n) });
    return n;
  }) }));
  return { days: out, changes };
}

/** The program is a queue, not a calendar: a missed workout simply stays next. */
export function nextDay(program: Pick<Program, 'days'>, done: { dayId: string | null; startedAt: number }[]): ProgramDay {
  const ids = program.days.map((d) => d.id);
  const last = done.filter((s) => s.dayId && ids.includes(s.dayId)).sort((a, b) => b.startedAt - a.startedAt)[0];
  return program.days[last ? (ids.indexOf(last.dayId!) + 1) % ids.length : 0]!;
}

/** Muscles in this day whose direct work was more recent than the minimum gap. */
export function recoveryConflicts(day: ProgramDay, last: Partial<Record<Muscle, number>>, library: LibraryExercise[], minHours: number, now: number): { muscle: Muscle; hours: number }[] {
  const muscles = new Set(day.items.flatMap((i) => library.find((e) => e.id === i.exerciseId)?.pattern === 'mobility' ? [] : library.find((e) => e.id === i.exerciseId)?.primary ?? []));
  return [...muscles].flatMap((m) => { const t = last[m]; const h = t ? (now - t) / 3_600_000 : Infinity; return h < minHours ? [{ muscle: m, hours: Math.round(h) }] : []; });
}
