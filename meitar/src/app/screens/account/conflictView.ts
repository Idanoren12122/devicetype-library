import type { Entity, EntityType, LibraryExercise, Program, SetLog } from '../../../shared/model';
import { localName } from '../../../shared/engine/planner';
import { fmtDate, fmtTime, getLang, hm, num, t, tl, w } from '../../lib/i18n';
import { ACT, AREA, BODYGOAL, DAYS, EQUIP, EXP, GIRTH, GOAL, MUSCLE, SLOT } from '../../lib/names';

type Line = [label: string, value: string];
type Look = { ex: (id: string) => LibraryExercise | undefined };
const NAME: Partial<Record<EntityType, () => string>> = {
  profile: () => t('הפרופיל והמטרות', 'Profile and goals'), program: () => t('תוכנית', 'Program'), template: () => t('תבנית אימון', 'Workout template'), session: () => t('אימון', 'Workout'), set: () => t('סט', 'Set'), exercise: () => t('תרגיל אישי', 'Custom exercise'), gym: () => t('חדר כושר', 'Gym'), machine: () => t('מכונה', 'Machine'), exerciseNote: () => t('הערה לתרגיל', 'Exercise note'),
  body: () => t('מדידת גוף', 'Body measurement'), food: () => t('מזון', 'Food'), meal: () => t('ארוחה', 'Meal'), recipe: () => t('מתכון', 'Recipe'), nutritionTarget: () => t('יעד תזונה', 'Nutrition target'), sleep: () => t('שינה', 'Sleep'), recovery: () => t('התאוששות', 'Recovery'), supplement: () => t('תוסף', 'Supplement'),
};
const none = () => t('ריק', 'Empty'); const yes = (b: boolean) => (b ? t('כן', 'Yes') : t('לא', 'No')); const n = (v: number | null | undefined, unit = '') => (v === null || v === undefined ? t('לא צוין', 'Not set') : `${num(v, 1)}${unit && ` ${unit}`}`); const list = (l: string[]) => l.filter(Boolean).join(', ') || none();
/** Keeps a run of numbers in order inside Hebrew, and on one line. */
const ltr = (x: string) => `\u2066${x.replaceAll('–', '\u2060–\u2060')}\u2069`;
const reps = (s: SetLog) => `${s.repsMax ? ltr(`${s.reps}–${s.repsMax}`) : s.reps}${s.partials ? ` + ${t(`${s.partials} חלקיות`, `${s.partials} partial`)}` : ''}`;

function lines(type: EntityType, data: unknown, { ex }: Look): Line[] {
  const e = (id: string) => { const x = ex(id); return x ? tl(x.name) : t('תרגיל אישי', 'Custom exercise'); }; const items = (l: { exerciseId: string; sets: number; repMin: number; repMax: number }[]) => list(l.map((i) => `${e(i.exerciseId)} ${ltr(`${i.sets}×${i.repMin}–${i.repMax}`)}`)); const lang = getLang();
  switch (type) {
    case 'profile': { const p = data as Entity<'profile'>; return [[t('שם', 'Name'), p.name || none()], [t('מטרות', 'Goals'), list(p.goals.map((g) => tl(GOAL[g])))], [t('מטרת תזונה', 'Nutrition goal'), tl(BODYGOAL[p.bodyGoal])], [t('ניסיון', 'Experience'), tl(EXP[p.experience])], [t('אימונים בשבוע', 'Workouts a week'), String(p.daysPerWeek)], [t('דקות לאימון', 'Minutes'), String(p.sessionMinutes)], [t('ימים', 'Days'), list(p.preferredDays.map((d) => tl(DAYS[d]!)))], [t('ציוד', 'Equipment'), list(p.equipment.map((x) => tl(EQUIP[x])))], [t('שרירים בעדיפות', 'Priority muscles'), list(p.priorityMuscles.map((m) => tl(MUSCLE[m])))], [t('מגבלות', 'Limitations'), list(p.limitations.map((l) => tl(AREA[l.area])))], [t('גובה', 'Height'), n(p.heightCm, t('ס״מ', 'cm'))], [t('תאריך לידה', 'Date of birth'), p.birthDate ? fmtDate(p.birthDate, { dateStyle: 'medium' }) : t('לא צוין', 'Not set')], [t('תנועה ביום', 'Daily movement'), tl(ACT[p.activity])], [t('אהובים', 'Favourites'), list(p.favorites.map(e))], [t('לא רצויים', 'Dislikes'), list(p.dislikes.map(e))]]; }
    case 'program': { const p = data as Program; return [[t('שם', 'Name'), localName(p.name, lang)], ...p.days.map((d): Line => [localName(d.name, lang), items(d.items)])]; }
    case 'template': { const p = data as Entity<'template'>; return [[t('שם', 'Name'), localName(p.name, lang)], [t('תרגילים', 'Exercises'), items(p.items)]]; }
    case 'session': { const s = data as Entity<'session'>; return [[t('שם', 'Name'), localName(s.name, lang)], [t('תאריך', 'Date'), `${fmtDate(s.date)} ${fmtTime(s.startedAt)}`], [t('מצב', 'Status'), s.status === 'done' ? t('הסתיים', 'Finished') : t('פתוח', 'Open')], [t('תרגילים', 'Exercises'), items(s.items)], [t('הערה', 'Note'), s.note || none()]]; }
    case 'set': { const s = data as SetLog; return [[t('תרגיל', 'Exercise'), e(s.exerciseId)], [t('משקל', 'Load'), `${w(s.weight)}${s.load === 'perSide' ? ` ${t('לכל צד', 'per side')}` : ''}${s.certainty === 'exact' ? '' : ` (${t('משוער', 'estimated')})`}`], [t('חזרות', 'Reps'), reps(s)], [t('סוג', 'Type'), s.kind === 'warmup' ? t('חימום', 'Warm-up') : t('סט עבודה', 'Work set')], ['RIR', n(s.rir)], [t('כשל', 'Failure'), yes(s.failure)], [t('הערה', 'Note'), s.note || none()]]; }
    case 'exercise': { const x = data as Entity<'exercise'>; return [[t('שם', 'Name'), tl(x.name)], [t('שרירים', 'Muscles'), list([...x.primary, ...x.secondary].map((m) => tl(MUSCLE[m])))], [t('ציוד', 'Equipment'), list(x.equipment.map((q) => tl(EQUIP[q])))], [t('דגשים', 'Cues'), list(x.cues[lang])]]; }
    case 'gym': { const g = data as Entity<'gym'>; return [[t('שם', 'Name'), g.name], [t('ציוד', 'Equipment'), list(g.equipment.map((q) => tl(EQUIP[q])))]]; }
    case 'machine': { const m = data as Entity<'machine'>; return [[t('שם', 'Name'), m.name], [t('תרגיל', 'Exercise'), e(m.exerciseId)], [t('קפיצת משקל', 'Weight step'), m.increment === null ? t('לא צוין', 'Not set') : w(m.increment)], [t('הערה', 'Note'), m.note || none()]]; }
    case 'exerciseNote': { const x = data as Entity<'exerciseNote'>; return [[t('תרגיל', 'Exercise'), e(x.exerciseId)], [t('הערה', 'Note'), x.text]]; }
    case 'body': { const b = data as Entity<'body'>; return [[t('תאריך', 'Date'), fmtDate(b.date)], [t('משקל', 'Weight'), b.weightKg === null ? t('לא צוין', 'Not set') : w(b.weightKg)], [t('אחוז שומן', 'Body fat'), n(b.fatPct, '%')], ...Object.entries(b.girths).map(([k, v]): Line => [tl(GIRTH[k as keyof typeof GIRTH]), n(v, t('ס״מ', 'cm'))])]; }
    case 'food': { const f = data as Entity<'food'>; return [[t('שם', 'Name'), f.name], [t('מותג', 'Brand'), f.brand || none()], [t(`קק״ל ל-100 ${f.basis === 'ml' ? 'מ״ל' : 'גרם'}`, `kcal per 100 ${f.basis}`), n(f.per100.kcal)], [t('חלבון', 'Protein'), n(f.per100.protein)], [t('פחמימות', 'Carbs'), n(f.per100.carbs)], [t('שומן', 'Fat'), n(f.per100.fat)], [t('מועדף', 'Favourite'), yes(f.favorite)]]; }
    case 'meal': { const m = data as Entity<'meal'>; return [[t('מתי', 'When'), `${fmtDate(m.date)}, ${tl(SLOT[m.slot])}`], [t('מה נאכל', 'Items'), list(m.items.map((i) => `${i.name}${i.grams === null ? '' : ` ${num(i.grams * i.fraction)} ${i.unit === 'ml' ? t('מ״ל', 'ml') : t('גרם', 'g')}`}`))], [t('קק״ל', 'kcal'), num(m.items.reduce((s, i) => s + i.macros.kcal, 0))], [t('הערה', 'Note'), m.note || none()]]; }
    case 'recipe': { const r = data as Entity<'recipe'>; return [[t('שם', 'Name'), r.name], [t('מנות', 'Portions'), n(r.portions)], [t('רכיבים', 'Ingredients'), list(r.items.map((i) => `${i.name}${i.grams === null ? '' : ` ${num(i.grams)}`}`))], [t('הכנה', 'Method'), r.instructions || none()]]; }
    case 'nutritionTarget': { const x = data as Entity<'nutritionTarget'>; return [[t('החל מ', 'From'), fmtDate(x.from)], [t('קק״ל', 'kcal'), num(x.macros.kcal)], [t('חלבון', 'Protein'), n(x.macros.protein)], [t('פחמימות', 'Carbs'), n(x.macros.carbs)], [t('שומן', 'Fat'), n(x.macros.fat)], [t('מים', 'Water'), n(x.waterMl, t('מ״ל', 'ml'))]]; }
    case 'sleep': { const s = data as Entity<'sleep'>; return [[t('תאריך', 'Date'), fmtDate(s.date)], [t('משך', 'Duration'), hm(s.minutes)], [t('הירדמות', 'Asleep'), s.bedAt ? fmtTime(s.bedAt) : t('לא צוין', 'Not set')], [t('יקיצה', 'Awake'), s.wakeAt ? fmtTime(s.wakeAt) : t('לא צוין', 'Not set')], [t('איכות', 'Quality'), n(s.quality)]]; }
    case 'recovery': { const r = data as Entity<'recovery'>; return [[t('תאריך', 'Date'), fmtDate(r.date)], [t('עייפות', 'Fatigue'), n(r.fatigue)], [t('כאבי שרירים', 'Soreness'), n(r.soreness)], [t('סטרס', 'Stress'), n(r.stress)], [t('מוכנות', 'Readiness'), n(r.readiness)], [t('מוטיבציה', 'Motivation'), n(r.motivation)], [t('הערה', 'Note'), r.note || none()]]; }
    case 'supplement': { const s = data as Entity<'supplement'>; return [[t('שם', 'Name'), s.name], [t('מינון', 'Dose'), s.dose || none()], [t('פעיל', 'Active'), yes(s.active)]]; }
    default: return [];
  }
}
/** A title that names the thing, and only the lines on which the two versions differ. */
export function compare(type: EntityType, current: unknown, other: unknown, look: Look): { kind: string; title: string; current: Line[]; other: Line[] } {
  const a = current ? lines(type, current, look) : [], b = other ? lines(type, other, look) : []; const A = new Map(a), B = new Map(b); const missing = t('לא קיים', 'Not there');
  const keys = [...new Set([...A.keys(), ...B.keys()])].filter((k) => A.get(k) !== B.get(k)); const any = a.length ? a : b;
  const pick = (m: Map<string, string>): Line[] => (m.size ? (keys.length ? keys.map((k): Line => [k, m.get(k) ?? missing]) : [[t('פרטים נוספים', 'Other details'), t('יש הבדל בפרטים שלא מוצגים כאן', 'Differs in details not shown here')]]) : []);
  return { kind: NAME[type]?.() ?? t('רשומה', 'Record'), title: type === 'profile' ? '' : (any[0]?.[1] ?? ''), current: pick(A), other: pick(B) };
}
