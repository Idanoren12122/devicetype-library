/** Answers about the user's own data. Read only. Each has a short text and, behind a tap, the detail and sources. */
import type { Muscle, ProgramItem, SessionItem } from '../../shared/model';
import { current, fractional, isPlateau, lastTrained, records, trend, weeklyVolume } from '../../shared/engine/analytics';
import { byReps, isTimed } from '../../shared/content/flags';
import { prescribe } from '../../shared/engine/defaults';
import { CARE_TEXT, type GoalOption, activeTarget, calibrationOf, compareGoals, mealTotal, sum } from '../../shared/engine/nutrition';
import { macroMissing } from '../../shared/food/calc';
import { foodDays, wholeDays } from '../screens/progress/model';
import { localName } from '../../shared/engine/planner';
import { readiness, recentSleep, sleepDays } from '../../shared/engine/recovery';
import { type SetRow, addDays, fromDate, round1, toDate, weekStart } from '../../shared/engine/util';
import { all, byA, byB, range } from '../lib/db';
import { clock, fmtDate, getLang, hm, num, t, tl, w } from '../lib/i18n';
import { histories, plateauReasons } from '../lib/insights';
import { MUSCLE } from '../lib/names';
import { type Active, brief, newItem } from '../lib/training';
import { type Option, type Reply, chip } from './brain';
import { type Env, doubt, exName, exposureText, live, machineName, planned, repsText, setText } from './state';
import { planWeek } from './week';

const today = () => toDate(Date.now());
const src = (key: string) => chip('src', `refs:${key}`, t('מקורות', 'Sources'));
const isolate = (s: string) => `\u2066${s}\u2069`;

/** The exercise as it stands in the open workout, the program, or on its own. */
async function look(id: string, env: Env) {
  const e = env.ex(id); if (!e) return null; const l = await live(); const inHand = l?.session.items.find((i) => i.exerciseId === id && !i.skipped); const p = inHand ? null : await planned(); const it: ProgramItem = inHand ?? p?.program.days.flatMap((d) => d.items).find((i) => i.exerciseId === id) ?? newItem(e, env.profile);
  const session: Active = l?.session ?? { id: '-', name: '', date: today(), startedAt: Date.now(), endedAt: null, status: 'active', programId: null, programRevision: null, dayId: null, gymId: env.profile.gymId, readiness: null, note: '', items: [] };
  const item: SessionItem = { ...it, skipped: false, replacedFrom: null }; return { e, item, l, inHand: !!inHand, b: await brief(session, item, e, env.profile, env.ex) };
}
const gone = (): Reply => ({ text: t('התרגיל לא נמצא.', 'Exercise not found.') });

export async function answerPrevious(id: string | null, env: Env): Promise<Reply> {
  if (!id) {
    const s = (await byB('session', 'done')).sort((a, b) => b.startedAt - a.startedAt)[0]; if (!s) return { text: t('עוד אין אימון שמור.', 'No workout is saved yet.') };
    const sets = ((await byB('set', s.id)) as SetRow[]).filter((x) => x.kind === 'work').sort((a, b) => a.order - b.order); const ids = [...new Set(sets.map((x) => x.exerciseId))];
    return { text: `${localName(s.name, getLang())}, ${fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'short' })}:\n${ids.map((x) => `• ${exName(env.ex(x))}: ${exposureText(sets.filter((y) => y.exerciseId === x))}`).join('\n')}`, chips: [chip('go', `/session/${s.id}`, t('האימון המלא', 'Full workout'))] };
  }
  const e = env.ex(id); if (!e) return gone(); const l = await live(); const sets = ((await byA('set', id)) as SetRow[]).filter((s) => s.kind === 'work' && s.sessionId !== l?.session.id); const sessions = new Map((await byB('session', 'done')).map((s) => [s.id, s]));
  const mine = sets.filter((s) => sessions.has(s.sessionId)).sort((a, b) => sessions.get(b.sessionId)!.startedAt - sessions.get(a.sessionId)!.startedAt || a.order - b.order); if (!mine.length) return { text: t(`${tl(e.name)}: אין עדיין רישום קודם.`, `${tl(e.name)}: nothing logged before.`) };
  // On a machine in hand, the comparable session is the last one on that same machine.
  const item = l?.session.items.find((i) => i.exerciseId === id && !i.skipped); const same = item ? mine.filter((s) => s.machineId === item.machineId) : mine; const pool = same.length ? same : mine; const first = pool[0]!; const rows = pool.filter((s) => s.sessionId === first.sessionId && s.machineId === first.machineId); const date = sessions.get(first.sessionId)!.date;
  const machine = await machineName(first.machineId); const other = item && !same.length ? t(' זו מכונה אחרת, אז המשקלים לא בהכרח מקבילים.', ' That was a different machine, so loads may not match.') : ''; const marks = [...new Set(rows.flatMap((r) => doubt(r.certainty, r.weight) ?? []))];
  const lines = rows.map((r, k) => `${k + 1}. ${setText(r)}${r.rir !== null ? t(` · ${r.rir} בטנק`, ` · ${r.rir} RIR`) : ''}${r.failure ? t(' · כשל', ' · failure') : ''}${r.restSec ? t(` · אחרי מנוחה ${r.restMeasured ? '' : 'של כ־'}${clock(r.restSec)}`, ` · after ${r.restMeasured ? '' : '~'}${clock(r.restSec)} rest`) : ''}`);
  return { text: `${tl(e.name)}, ${fmtDate(date)}${machine ? ` · ${machine}` : ''}:\n${exposureText(rows)}${marks.length ? ` (${marks.join(', ')})` : ''}.${other}`, details: lines.join('\n'), chips: [chip('go', `/exercise/${id}`, t('כל ההיסטוריה', 'Full history'))] };
}

const TEST: Record<string, [string, string]> = {
  load: ['להוריד משקל כך שכל הסטים ייכנסו לטווח, ולעלות משם.', 'Lower the load until every set lands in the range, then build back up.'], rest: ['לנוח את הזמן המומלץ לפני כל סט, בלי לשנות שום דבר אחר.', 'Take the full suggested rest before each set and change nothing else.'],
  recovery: ['לשמור על אותו אימון ולתת לשינה שבועיים מסודרים.', 'Keep the same training and give sleep two steady weeks.'], technique: ['לקבע טווח תנועה מלא ומשקל אחד, גם אם זה פחות משקל.', 'Fix one load and a full range, even if the load is lower.'],
  volume_low: ['להוסיף סט אחד בשבוע לשריר הזה.', 'Add one weekly set for this muscle.'], volume_high: ['להוריד סט אחד בשבוע ולראות אם הסטים שנשארו משתפרים.', 'Drop one weekly set and see if the remaining ones improve.'], order: ['לעשות את התרגיל תמיד באותו מקום באימון, רצוי מוקדם.', 'Do it at the same point of the workout every time, ideally early.'],
};
export async function answerStuck(id: string, env: Env): Promise<Reply> {
  const e = env.ex(id); if (!e) return gone(); const h = current((await histories(env.library)).filter((x) => x.ex.id === id)); const go = chip('go', `/exercise/${id}`, t('גרף והיסטוריה', 'Chart and history'));
  if (!h) return { text: t(`אין עדיין רישומים של ${tl(e.name)}.`, `No ${tl(e.name)} logged yet.`) }; const tr = trend(h.hist, byReps(e)); const machine = h.machineName ? ` · ${h.machineName}` : '';
  if (tr.status === 'insufficient') return { text: t(`${tl(e.name)}${machine}: יש ${tr.n} אימונים להשוואה לאורך ${tr.days} ימים. כדי לזהות תקיעות צריך לפחות 5 לאורך שלושה שבועות.`, `${tl(e.name)}${machine}: ${tr.n} comparable sessions over ${tr.days} days. Spotting a stall takes at least 5 over three weeks.`), chips: [go] };
  const pct = isolate(`${tr.pctPerWeek! > 0 ? '+' : ''}${tr.pctPerWeek}%`); const why = await plateauReasons(h, env.library); const real = why.filter((x) => x.support === 'supported' && x.key !== 'noise'); const unknown = why.filter((x) => x.support === 'unknown'), ruled = why.filter((x) => x.support === 'not_supported'); const top = real[0];
  if (tr.status === 'up') return { text: t(`${tl(e.name)} דווקא מתקדם: ${pct} בשבוע, ב־${tr.n} אימונים. אין סיבה לשנות.`, `${tl(e.name)} is actually improving: ${pct} a week over ${tr.n} sessions. No reason to change.`), chips: [go] };
  const head = isPlateau(h.hist, byReps(e)) ? t(`${tl(e.name)}${machine}: אין שיא חדש. המגמה ${pct} בשבוע, ב־${tr.n} אימונים.`, `${tl(e.name)}${machine}: no new best. Trend ${pct} a week over ${tr.n} sessions.`) : t(`${tl(e.name)}${machine}: המגמה ${pct} בשבוע. עדיין מוקדם לקרוא לזה תקיעות.`, `${tl(e.name)}${machine}: trend ${pct} a week. Too early to call it a stall.`);
  const test = top && TEST[top.key] ? t(...TEST[top.key]!) : t('להמשיך עוד 2–3 אימונים בלי שינוי, ולסמן מנוחה וטכניקה כדי שיהיה מה לבדוק.', 'Do 2–3 more sessions unchanged, and mark rest and technique so there is something to check.');
  const list = (title: string, x: typeof why) => (x.length ? `**${title}**\n${x.map((y) => `• ${tl(y.title)}: ${tl(y.detail)}`).join('\n')}` : '');
  return { text: `${head}\n${top ? t(`הממצא הבולט: ${tl(top.title)}. ${tl(top.detail)}`, `Main finding: ${tl(top.title)}. ${tl(top.detail)}`) : t('בנתונים אין הסבר ברור.', 'The data shows no clear explanation.')}\n**${t('שינוי אחד לבדיקה', 'One change to test')}:** ${test}`,
    details: [list(t('ממצאים מהיומן', 'Findings from your log'), real), list(t('השערות, אין מספיק נתונים', 'Hypotheses, not enough data'), [...unknown, ...why.filter((x) => x.key === 'noise' && x.support === 'supported')]), list(t('נבדק ולא נתמך', 'Checked, not supported'), ruled)].filter(Boolean).join('\n\n'), chips: [go, src('plateau')] };
}

export async function answerReps(id: string | null, env: Env): Promise<Reply> {
  const p = env.profile; const e = id ? env.ex(id) : undefined; const rx = prescribe(p, e ?? { primary: ['chest'], compound: true }, id ?? '', env.catalog?.principles); const own = p.principles.repMin !== undefined || p.principles.repMax !== undefined; const x = e ? await look(e.id, env) : null; const plan = e ? null : await planned(); const ranges = new Map<string, number>(); for (const i of plan?.program.days.flatMap((d) => d.items) ?? []) if (env.ex(i.exerciseId)?.pattern !== 'mobility' && !isTimed(i.exerciseId)) { const k = `${i.repMin}–${i.repMax}`; ranges.set(k, (ranges.get(k) ?? 0) + 1); }
  // Without a named exercise the answer is about the program in use, not about a default nobody follows.
  const used = [...ranges].sort((a, b) => b[1] - a[1]); const main = used[0]?.[0].split('–').map(Number); const lo = x?.item.repMin ?? main?.[0] ?? rx.repMin, hi = x?.item.repMax ?? main?.[1] ?? rx.repMax; const fits = lo === rx.repMin && hi === rx.repMax;
  const where = e ? `${tl(e.name)}: ` : ''; const n = x?.b.history.length ?? 0; const tr = x ? trend(x.b.history, byReps(x.e)) : null;
  const more = used.length > 1 ? t(` ברוב התרגילים בתוכנית. בשאר: ${used.slice(1, 4).map(([k]) => k).join(', ')}`, ` for most of your program. The rest: ${used.slice(1, 4).map(([k]) => k).join(', ')}`) : used.length ? t(' בכל התוכנית', ' across your program') : '';
  const why = (e || used.length) && !fits && !(own && rx.personal) ? t(`כך זה נקבע בתוכנית שלך. ברירת המחדל למטרה שלך היא ${rx.repMin}–${rx.repMax}, ושתיהן בונות שריר.`, `That is what your program sets. The default for your goal is ${rx.repMin}–${rx.repMax}; both build muscle.`) : own && rx.personal ? t('זו העדפה ששמרת, והיא קובעת.', 'It is a preference you saved, and it decides.') : rx.goal === 'strength' || rx.goal === 'performance' ? t('כי המטרה היא כוח, ומשקל כבד יחסית מתאמן ישירות עליו.', 'Because the goal is strength, and heavier loads train it directly.') : rx.goal === 'endurance' ? t('כי המטרה היא סיבולת, והיא נבנית בסטים ארוכים.', 'Because the goal is endurance, which is built with longer sets.') : t('כי זה טווח נוח לצבור בו סטים קשים. לשריר עצמו גם טווחים אחרים עובדים.', 'Because it is a practical range for hard sets. Other ranges build muscle too.');
  return { text: `${where}${lo}–${hi}${more}. ${why}`, chips: [src('reps'), chip('go', '/coach?view=about', t('לשנות העדפה', 'Change preference'))], details: [
    `**${t('העדפה', 'Preference')}**\n${own ? t(`${repsText({ reps: p.principles.repMin ?? lo, repsMax: p.principles.repMax ?? hi, partials: 0 })} חזרות, כפי ששמרת. זו בחירה אישית ולא מסקנה מדעית.`, `${repsText({ reps: p.principles.repMin ?? lo, repsMax: p.principles.repMax ?? hi, partials: 0 })} reps, as you saved. A personal choice, not a scientific conclusion.`) : t('לא שמרת העדפה, אז זו ברירת המחדל למטרה ולניסיון שלך.', 'None saved, so this is the default for your goal and experience.')}`,
    `**${t('היומן שלך', 'Your log')}**\n${!e ? t('לא נבחר תרגיל.', 'No exercise chosen.') : !tr || tr.status === 'insufficient' ? t(`${n === 1 ? 'אימון אחד' : `${n} אימונים`} להשוואה. מעט מדי כדי לדעת מה עובד לך יותר.`, `${n} comparable session${n === 1 ? '' : 's'}. Too few to know what works better for you.`) : t(`מגמה של ${isolate(`${tr.pctPerWeek}%`)} בשבוע ב־${tr.n} אימונים. זה לא משווה בין טווחים.`, `Trend of ${tr.pctPerWeek}% a week over ${tr.n} sessions. That does not compare ranges.`)}`,
    `**${t('מחקר', 'Research')}**\n${t('כשהסטים קרובים לכשל, צמיחת השריר דומה בטווח רחב של חזרות. לכוח מרבי, משקל כבד עדיף. אלה ממוצעים של קבוצות, לא תחזית אישית.', 'When sets are taken close to failure, muscle growth is similar across a wide range of reps. For maximal strength, heavier loads do better. These are group averages, not a personal forecast.')}`,
  ].join('\n\n') };
}

export async function answerAdvice(id: string, env: Env): Promise<Reply> {
  const x = await look(id, env); if (!x) return gone(); const { b, e, item } = x; const a = b.advice; const range = `${item.repMin}–${item.repMax}`;
  return { text: a.weight === null || a.action === 'calibrate' && !b.last ? t(`${tl(e.name)}: אין עדיין משקל קודם מאומת. לבחור משקל שמשאיר 2–3 חזרות בטנק, ולרשום אותו.`, `${tl(e.name)}: no verified earlier load. Pick one that leaves 2–3 reps in reserve and log it.`) : t(`${tl(e.name)}: ${b.load === 'bodyweight' && !a.weight ? 'משקל גוף' : w(a.weight)}, ${range} חזרות. ${tl(a.reason)}`, `${tl(e.name)}: ${b.load === 'bodyweight' && !a.weight ? 'bodyweight' : w(a.weight)}, ${range} reps. ${tl(a.reason)}`),
    details: [b.last ? t(`פעם קודמת, ${fmtDate(b.last.date)}: ${exposureText(b.lastRaw)}.`, `Last time, ${fmtDate(b.last.date)}: ${exposureText(b.lastRaw)}.`) : '', ...a.notes.map(tl), ...(a.estimated ? [t('ההצעה מבוססת על משקל משוער.', 'Based on an estimated load.')] : [])].filter(Boolean).join('\n'), chips: [src('progression')] };
}
export async function answerRest(id: string, env: Env): Promise<Reply> {
  const x = await look(id, env); if (!x) return gone(); const rx = prescribe(env.profile, x.e, id, env.catalog?.principles);
  return { text: t(`${tl(x.e.name)}: ${clock(x.b.rest)} דקות. אם הנשימה עוד לא חזרה, אפשר יותר.`, `${tl(x.e.name)}: ${clock(x.b.rest)}. Take longer if your breathing hasn’t settled.`), chips: [src('rest')], details: x.item.restSec ? t('זה הזמן שנקבע לתרגיל הזה בתוכנית.', 'This is the time set for this exercise in the program.') : t(`נקודת המוצא למטרה שלך היא ${clock(x.e.compound ? rx.restCompound : rx.restIsolation)}. היא מותאמת לפי מאמץ הסט האחרון ולפי מה שעבד ביומן.`, `The starting point for your goal is ${clock(x.e.compound ? rx.restCompound : rx.restIsolation)}, adjusted for the last set’s effort and what worked in your log.`) };
}
export async function answerWarmup(id: string, env: Env): Promise<Reply> {
  const x = await look(id, env); if (!x) return gone(); const l = x.b.warmup; if (!l.length) return { text: t(`${tl(x.e.name)}: אין צורך בסטי חימום נפרדים. השריר כבר חם או שהמשקל קל.`, `${tl(x.e.name)}: no separate warm-up sets needed. The muscle is already warm or the load is light.`) };
  return { text: `${tl(x.e.name)}:\n${l.map((s, k) => `${k + 1}. ${s.weight === null ? t('משקל קל', 'light load') : w(s.weight)} × ${s.reps}`).join('\n')}`, details: t('סטי חימום לא נספרים בנפח השבועי. לרישום: ״חימום 40 ל־8״.', 'Warm-ups don’t count towards weekly volume. To log one: “warm-up 40 for 8”.') };
}
export async function answerVolume(muscles: Muscle[], env: Env): Promise<Reply> {
  const [sets, sessions] = [(await all('set')) as SetRow[], await all('session')]; const wv = weeklyVolume(sets, sessions, env.ex, today(), 5); const now = wv.at(-1)!.volume; const past = wv.slice(0, 4).filter((x) => x.sessions); const m = [...new Set(muscles)];
  const show = m.length ? m : (Object.keys(now) as Muscle[]).filter((x) => now[x].direct).sort((a, b) => now[b].direct - now[a].direct).slice(0, 8); if (!show.length) return { text: t('השבוע עוד לא נרשמו סטי עבודה.', 'No work sets logged this week yet.') };
  const line = (x: Muscle) => t(`${tl(MUSCLE[x])}: ${round1(now[x].direct)} סטים ישירים${now[x].indirect ? ` ו־${round1(now[x].indirect)} עקיפים` : ''}`, `${tl(MUSCLE[x])}: ${round1(now[x].direct)} direct sets${now[x].indirect ? ` and ${round1(now[x].indirect)} indirect` : ''}`);
  return { text: `${t('השבוע:', 'This week:')}\n${show.map(line).join('\n')}`, details: past.length ? show.map((x) => t(`${tl(MUSCLE[x])}: ממוצע ${round1(past.reduce((s, y) => s + y.volume[x].direct, 0) / past.length)} ישירים בשבוע`, `${tl(MUSCLE[x])}: averaging ${round1(past.reduce((s, y) => s + y.volume[x].direct, 0) / past.length)} direct a week`)).join('\n') + `\n${t(`לפי ${past.length} שבועות קודמים עם אימונים.`, `Over ${past.length} earlier weeks with workouts.`)}` : undefined, chips: [chip('go', '/progress', t('כל השרירים', 'All muscles')), src('volume')] };
}

export async function answerRecord(id: string, env: Env): Promise<Reply> {
  const e = env.ex(id); if (!e) return gone(); const l = (await histories(env.library)).filter((x) => x.ex.id === id).sort((a, b) => b.hist.length - a.hist.length); const go = chip('go', `/exercise/${id}`, t('גרף והיסטוריה', 'Chart and history'));
  const lines = l.flatMap((h) => { const r = records(h.hist); if (!r.heaviest) return []; const at = h.machineName ? `${h.machineName}: ` : ''; const b = r.bestE1rm; return [`${at}${w(r.heaviest.weight)} × ${r.heaviest.reps}, ${fmtDate(r.heaviest.date)}.${b && (b.weight !== r.heaviest.weight || b.reps !== r.heaviest.reps) ? t(` הסט החזק ביותר לפי הערכה: ${w(b.weight)} × ${b.reps}, ${fmtDate(b.date)}.`, ` Strongest set by estimate: ${w(b.weight)} × ${b.reps}, ${fmtDate(b.date)}.`) : ''}`]; });
  return lines.length ? { text: `${tl(e.name)}\n${lines.join('\n')}`, chips: [go] } : { text: t(`אין עדיין משקל מאומת ב${tl(e.name)}.`, `No verified load on ${tl(e.name)} yet.`) };
}
interface Finding { line: string; step: string; ref?: string; stuck?: { id: string; name: string } }
/** "What should I improve?" Only what the log supports, largest first, and one step. Areas without enough data are named, not guessed. */
export async function answerImprove(env: Env): Promise<Reply> {
  const d = today(); const from = addDays(d, -28); const [hist, sets, sessions, plan] = await Promise.all([histories(env.library), all('set'), all('session'), planned()]); const pct = (n: number) => isolate(`${n > 0 ? '+' : ''}${n}%`);
  const out: Finding[] = [], missing: string[] = [], rising: string[] = []; const recent = hist.filter((h) => h.hist[0] && h.hist[0].date >= from && current(hist.filter((o) => o.ex.id === h.ex.id)) === h).map((h) => ({ h, tr: trend(h.hist, byReps(h.ex)), name: `${tl(h.ex.name)}${h.machineName ? ` · ${h.machineName}` : ''}` }));
  const known = recent.filter((x) => x.tr.status !== 'insufficient'); if (!known.length) missing.push(t('מגמה בתרגילים: צריך 4 אימונים לפחות של אותו תרגיל, לאורך שבועיים', 'Lift trends: at least 4 sessions of the same exercise over two weeks'));
  for (const x of known.filter((y) => y.tr.status === 'down').sort((a, b) => a.tr.pctPerWeek! - b.tr.pctPerWeek!)) out.push({ line: t(`${x.name}: ירידה, ${pct(x.tr.pctPerWeek!)} בשבוע, ${x.tr.n} אימונים ב־${x.tr.days} ימים`, `${x.name}: falling, ${pct(x.tr.pctPerWeek!)} a week, ${x.tr.n} sessions in ${x.tr.days} days`), step: t(`לבדוק מה השתנה ב${x.name}`, `Check what changed on ${x.name}`), ref: 'plateau', stuck: { id: x.h.ex.id, name: x.name } });
  for (const x of known.filter((y) => y.tr.status !== 'down' && isPlateau(y.h.hist, byReps(y.h.ex))).sort((a, b) => a.tr.pctPerWeek! - b.tr.pctPerWeek!)) out.push({ line: t(`${x.name}: אין שיא חדש, ${pct(x.tr.pctPerWeek!)} בשבוע, ${x.tr.n} אימונים ב־${x.tr.days} ימים`, `${x.name}: no new best, ${pct(x.tr.pctPerWeek!)} a week, ${x.tr.n} sessions in ${x.tr.days} days`), step: t(`לבדוק למה אין שיא חדש ב${x.name}`, `Check why ${x.name} has no new best`), ref: 'plateau', stuck: { id: x.h.ex.id, name: x.name } });
  for (const x of known) if (x.tr.status === 'up') rising.push(`${x.name} ${pct(x.tr.pctPerWeek!)}`);
  // Whole weeks only: a week that has just begun always looks low.
  const weeks = weeklyVolume(sets as SetRow[], sessions, env.ex, d, 5).slice(0, 4); const active = weeks.filter((x) => x.sessions).length;
  if (active < 3) missing.push(t('סטים לשריר: צריך 3 שבועות מלאים עם אימונים', 'Sets per muscle: 3 full weeks with workouts'));
  else {
    const care = new Set<Muscle>([...env.profile.priorityMuscles, ...(plan?.program.days.flatMap((x) => x.items) ?? []).flatMap((i) => { const e = env.ex(i.exerciseId); return e && e.pattern !== 'mobility' ? e.primary.slice(0, 1) : []; })]);
    const low = [...care].map((m) => ({ m, n: round1(weeks.reduce((s, x) => s + fractional(x.volume[m]), 0) / weeks.length), r: prescribe(env.profile, { primary: [m], compound: true }, '').weekly })).filter((x) => x.n < x.r[0]).sort((a, b) => a.n / a.r[0] - b.n / b.r[0]);
    for (const x of low) out.push({ line: t(`${tl(MUSCLE[x.m])}: ${x.n} סטים בשבוע ב־4 השבועות האחרונים. הטווח המומלץ ${isolate(`${x.r[0]}–${x.r[1]}`)}`, `${tl(MUSCLE[x.m])}: ${x.n} sets a week over the last 4 weeks. The suggested range is ${x.r[0]}–${x.r[1]}`), step: t(`להוסיף סט אחד או שניים בשבוע ל${tl(MUSCLE[x.m])}`, `Add one or two weekly sets for ${tl(MUSCLE[x.m])}`), ref: 'volume' });
  }
  if (env.prefs.modules.nutrition) {
    const meals = await range('meal', addDays(d, -14), addDays(d, -1)); /* Days marked unfinished, or holding a food without a protein value, would read as too little. */ const days = wholeDays(foodDays(meals, new Map((await all('diaryDay')).map((x) => [x.date, x.complete]))), d).filter((x) => !x.vague); const goal = activeTarget(await all('nutritionTarget'), env.profile, d)?.macros.protein;
    if (days.length < 5 || !goal) missing.push(goal ? t(`חלבון: ${days.length} ימים רשומים בשבועיים, צריך 5`, `Protein: ${days.length} logged days in two weeks, 5 needed`) : t('חלבון: אין עדיין יעד יומי', 'Protein: no daily target yet'));
    else { const avg = Math.round(days.reduce((a, x) => a + x.protein, 0) / days.length); if (avg < goal * 0.9) out.push({ line: t(`חלבון: ${avg} ג׳ ביום מול יעד ${Math.round(goal)}, לפי ${days.length} ימים רשומים בשבועיים`, `Protein: ${avg} g a day against a target of ${Math.round(goal)}, from ${days.length} logged days in two weeks`), step: t(`להוסיף כ־${Math.round((goal - avg) / 5) * 5} ג׳ חלבון ביום, אם הרישום מלא`, `Add about ${Math.round((goal - avg) / 5) * 5} g of protein a day, if the diary is complete`) }); }
  }
  if (env.prefs.modules.recovery) {
    const s = recentSleep(await range('sleep', addDays(d, -13), d), d, 14); if (s.n < 5) missing.push(t(`שינה: ${s.n} לילות רשומים בשבועיים, צריך 5`, `Sleep: ${s.n} logged nights in two weeks, 5 needed`));
    else if (s.avg! < 420) out.push({ line: t(`שינה: ${hm(s.avg!)} שעות בממוצע, ${s.n} לילות בשבועיים`, `Sleep: ${hm(s.avg!)} hours on average, ${s.n} nights in two weeks`), step: t('להקדים את השינה בחצי שעה בשבוע הקרוב', 'Go to bed half an hour earlier this week') });
  }
  const part = (title: string, x: string[]) => (x.length ? `**${title}**\n${x.map((y) => `• ${y}`).join('\n')}` : ''); const top = out[0]; const chips = [chip('go', '/progress', t('כל ההתקדמות', 'All progress'))];
  if (!top) return known.length || active >= 3 ? { text: t(`לא בולט משהו שצריך לשנות. ${rising.length} מתוך ${known.length} תרגילים עם מספיק נתונים עולים. הצעד הבא: להמשיך באותה תוכנית.`, `Nothing stands out. ${rising.length} of ${known.length} lifts with enough data are rising. Next step: keep the same program.`), details: [part(t('עולים', 'Rising'), rising), part(t('עוד אין מספיק נתונים', 'Not enough data yet'), missing)].filter(Boolean).join('\n\n') || undefined, chips } : { text: t('עוד אין מספיק נתונים לתשובה טובה. הצעד הבא: לרשום את האימון הקרוב.', 'There isn’t enough data for a good answer yet. Next step: log the coming workout.'), details: part(t('מה חסר', 'What is missing'), missing) };
  // One of each kind before a second of the same kind, so ten flat lifts do not hide a short night.
  const lifts = out.filter((x) => x.stuck), rest = out.filter((x) => !x.stuck); const show = [...lifts.slice(0, rest.length ? 2 : 3), ...rest].slice(0, 3); const more = out.filter((x) => !show.includes(x));
  return { text: `${show.map((x) => `• ${x.line}`).join('\n')}\n**${t('הצעד הבא', 'Next step')}:** ${top.step}.`, details: [part(t('עוד', 'Also'), more.slice(0, 8).map((x) => x.line)), part(t('עולים', 'Rising'), rising.slice(0, 8)), part(t('עוד אין מספיק נתונים', 'Not enough data yet'), missing)].filter(Boolean).join('\n\n') || undefined, chips: [...chips, ...(top.ref ? [src(top.ref)] : [])],
    ...(top.stuck ? { ask: { need: 'choice' as const, options: [{ label: t(`לבדוק את ${top.stuck.name}`, `Check ${top.stuck.name}`), cmd: { do: 'ask' as const, q: 'stuck' as const, exercise: top.stuck.id } }] } } : {}) };
}

/* -------------------------------------------------------------- the week */
/** `slots` counts the workouts still possible this week. A typed "two days this week" is read that way, and the reply says so. */
export async function answerWeek(slots: number, exact: boolean, env: Env): Promise<Reply> {
  const p = await planned(); if (!p) return { text: t('אין תוכנית פעילה להתאים.', 'There is no active program to adapt.'), chips: [chip('go', '/training', t('לבחור תוכנית', 'Choose a program'))] };
  const d = today(); const from = weekStart(d); const done = (await range('session', from, d)).filter((s) => s.status === 'done'); const sets = (await all('set')) as SetRow[]; const sessions = new Map((await all('session')).map((s) => [s.id, s])); const ids = new Set(done.map((s) => s.id));
  const left = 7 - new Date(fromDate(d)).getDay() - (done.some((s) => s.date === d) ? 1 : 0); const n = Math.min(slots, left); const last = lastTrained(sets, sessions, env.ex); const trained: Partial<Record<Muscle, number>> = {};
  for (const s of sets) if (ids.has(s.sessionId) && s.kind === 'work') for (const m of env.ex(s.exerciseId)?.primary ?? []) trained[m] = (trained[m] ?? 0) + (s.side === 'both' ? 1 : 0.5);
  if (n < 1) return { text: t('השבוע כבר נגמר מבחינת אימונים. התוכנית ממשיכה מאותה נקודה בשבוע הבא.', 'There is no training day left this week. The program continues from the same point next week.') };
  const plan = planWeek({ days: p.program.days, nextId: p.day.id, slots: n, doneDays: done.flatMap((s) => s.dayId ?? []), trained, hours: Object.fromEntries(Object.entries(last).map(([m, at]) => [m, (Date.now() - at) / 3_600_000])), profile: env.profile, library: env.library, catalog: env.catalog?.principles });
  if (!plan.sessions.length) return { text: t('כל ימי התוכנית כבר בוצעו השבוע. אין צורך להוסיף.', 'Every program day is already done this week. Nothing to add.') };
  const name = (i: number) => (plan.sessions[i]!.dayId ? localName(p.program.days.find((x) => x.id === plan.sessions[i]!.dayId)!.name, getLang()) : t(`אימון מרוכז ${i + 1}`, `Condensed workout ${i + 1}`));
  const list = plan.sessions.map((s, i) => `**${name(i)}** (${t(`כ־${s.minutes} דק׳`, `~${s.minutes} min`)})\n${s.items.filter((x) => env.ex(x.exerciseId)?.pattern !== 'mobility').map((x) => `${exName(env.ex(x.exerciseId))} ${isolate(`${x.sets}×${x.repMin}–${x.repMax}`)}`).join(', ')}`);
  const was = done.length ? t(`השבוע כבר ${done.length === 1 ? 'בוצע אימון אחד' : `בוצעו ${done.length} אימונים`} (${done.map((s) => localName(s.name, getLang())).join(', ')}).`, `${done.length} workout${done.length > 1 ? 's' : ''} done this week (${done.map((s) => localName(s.name, getLang())).join(', ')}).`) : t('השבוע עוד לא בוצע אימון.', 'No workout done yet this week.');
  const s0 = plan.sessions[0]!; const total = !exact && slots - done.length > 0 && done.length > 0 ? slots - done.length : 0; const names = (m: Muscle[]) => m.map((x) => tl(MUSCLE[x])).join(', ');
  const options: Option[] = [{ label: t(`להתחיל: ${name(0)}`, `Start: ${name(0)}`), cmd: s0.dayId ? { do: 'start', day: s0.dayId } : { do: 'plan', items: s0.items, name: 'אימון מרוכז|Condensed workout', left: plan.sessions.length - 1 } }];
  if (total) options.push({ label: slots === 2 ? t('הכוונה ליומיים בסך הכול', 'I meant two days in total') : t(`הכוונה ל־${slots} ימים בסך הכול`, `I meant ${slots} days in total`), cmd: { do: 'week', slots: total } });
  return { text: `${was} ${n < slots ? t(`נשארו ימים ל־${n}.`, `There are days left for ${n}.`) : n === 1 ? t('עוד אימון אחד:', 'One more:') : t(`עוד ${n} אימונים:`, `${n} more:`)}\n${list.join('\n')}`,
    details: [plan.asIs ? t('ימי התוכנית שנשארו נכנסים כמו שהם.', 'The remaining program days fit as they are.') : t('מה שלא אומן השבוע קיבל עדיפות, עם אותם תרגילים וסטים שבתוכנית.', 'What was not trained this week comes first, with the same exercises and sets as your program.'), plan.resting.length ? t(`לא באימון הראשון, כי אומנו לאחרונה: ${names(plan.resting)}.`, `Not in the first workout, trained too recently: ${names(plan.resting)}.`) : '', plan.missed.length ? t(`לא ייכנסו השבוע: ${names(plan.missed)}.`, `Won’t fit this week: ${names(plan.missed)}.`) : '', t('זו התאמה לשבוע הזה בלבד. התוכנית הקבועה לא משתנה.', 'This is for this week only. The program itself does not change.')].filter(Boolean).join('\n'),
    chips: [src('frequency')], ask: { need: 'choice', options } };
}

/* ----------------------------------------------------------------- sleep */
/** Four hours of sleep is not a verdict: ask how it feels, show today's plan, leave the choice to the person. */
export async function answerSleep(minutes: number, env: Env, logged = false): Promise<Reply> {
  const log = { label: t(`לרשום ${hm(minutes)} שעות שינה`, `Log ${hm(minutes)} of sleep`), cmd: { do: 'sleep' as const, minutes, feel: minutes < 390 } }; if (minutes < 30 || minutes > 960) return { text: t('כמה שעות בערך?', 'About how many hours?') };
  if (minutes >= 390 && !logged) return { text: t(`${hm(minutes)} שעות. לרשום?`, `${hm(minutes)} of sleep. Log it?`), ask: { need: 'choice', options: [log] } };
  const p = await planned(), l = await live(); const plan = l ? t(`פתוח עכשיו: ${localName(l.session.name, getLang())}.`, `Open now: ${localName(l.session.name, getLang())}.`) : p ? t(`הבא בתור: ${localName(p.day.name, getLang())}.`, `Next up: ${localName(p.day.name, getLang())}.`) : ''; void env;
  return { text: `${logged ? '' : t('לילה קצר. ', 'A short night. ')}${t('איך ההרגשה עכשיו?', 'How do you feel now?')} ${plan}`.trim(), details: t('לילה קצר אחד מוריד מעט ביצועים בממוצע, ויש הבדלים גדולים בין אנשים. ההרגשה בחימום אומרת יותר ממספר השעות.', 'One short night lowers performance a little on average, with large differences between people. How the warm-up feels says more than the hours.'), chips: [src('sleep')],
    ask: { need: 'choice', options: [{ label: t('מרגיש טוב', 'Feeling good'), cmd: { do: 'feel', level: 'good' } }, { label: t('ככה ככה', 'So-so'), cmd: { do: 'feel', level: 'ok' } }, { label: t('מותש', 'Exhausted'), cmd: { do: 'feel', level: 'bad' } }, ...(logged ? [] : [log])] } };
}
export async function answerFeel(level: 'good' | 'ok' | 'bad', env: Env): Promise<Reply> {
  const p = await planned(), l = await live(); const day = sleepDays(await byA('sleep', today()))[0]; const r = readiness(day ? { date: day.date, bedAt: null, wakeAt: null, minutes: day.minutes, quality: null, asleepKnown: day.asleep, inBedMinutes: null, tz: '' } : null, null); void env;
  const start: Option = { label: t('להתאמן כרגיל', 'Train as planned'), cmd: { do: 'start', day: null } }, light: Option = { label: t('גרסה קצרה', 'Short version'), cmd: { do: 'light' } }, later: Option = { label: t('לדחות למחר', 'Move to tomorrow'), cmd: { do: 'none' } };
  if (l) return { text: level === 'good' ? t('ממשיכים כרגיל.', 'Carry on as planned.') : t('אפשר להמשיך כרגיל, להוריד סט בכל תרגיל, או לעצור כאן. הכול נשמר.', 'Carry on, drop a set per exercise, or stop here. Everything is saved.'), ask: level === 'good' ? undefined : { need: 'choice', options: [{ label: t('ממשיכים', 'Carry on'), cmd: { do: 'none' } }, { label: t('לסיים כאן', 'Stop here'), cmd: { do: 'finish' } }] } };
  if (!p) return { text: t('אין אימון מתוכנן היום.', 'No workout is planned today.') };
  return { text: level === 'good' ? t('אז אפשר להתאמן כרגיל. החימום יגיד את האמת.', 'Then training as planned is fine. The warm-up will tell.') : t('שלוש אפשרויות, והבחירה שלך. התוכנית מחכה באותה נקודה בכל מקרה.', 'Three options, and it’s your call. The program waits at the same point either way.'), details: r.options.map((o) => `• ${tl(o)}`).join('\n') || undefined, ask: { need: 'choice', options: level === 'good' ? [start, light] : level === 'ok' ? [start, light, later] : [light, later, start] } };
}

/* ------------------------------------------------------------- nutrition */
export async function answerToday(env: Env, left = false): Promise<Reply> {
  const d = today(); const meals = await byA('meal', d); const have = sum(meals.map(mealTotal)); const target = activeTarget(await all('nutritionTarget'), env.profile, d); const hide = env.prefs.hideCalories; const f = (n: number) => num(Math.round(n)); const pair = (a: number, b: number | undefined) => (b ? isolate(`${f(a)} / ${f(b)}`) : f(a)); const m = target?.macros;
  if (left) {
    const go = [chip('go', '/nutrition', t('ליומן', 'Open diary'))]; if (!m) { const now = await answerToday(env); return { ...now, text: `${now.text} ${t('אין יעד יומי, אז אי אפשר לומר כמה נשאר.', 'There is no daily target, so there is no “left” to show.')}`, chips: [...now.chips!, chip('go', '/nutrition/targets', t('לקבוע יעד', 'Set a target'))] }; }
    const rest = (have: number, of: number, unit: string) => { const d = Math.round(of - have); return d >= 0 ? t(`נשארו ${f(d)} ${unit}`, `${f(d)} ${unit} left`) : t(`${f(-d)} ${unit} מעל היעד`, `${f(-d)} ${unit} over the target`); }; const vague = meals.some((x) => x.items.some((i) => macroMissing(i, 'protein')));
    return { text: `${meals.length ? '' : t('היום עוד לא נרשם אוכל. ', 'No food logged today yet. ')}${hide ? '' : `${rest(have.kcal, m.kcal, t('קק״ל', 'kcal'))}, `}${rest(have.protein, m.protein, t('ג׳ חלבון', 'g protein'))}.`, details: `${t('לפי מה שנרשם בלבד.', 'Based only on what was logged.')}${vague ? t(' בחלק מהמזונות חסרים ערכים, אז אכלת יותר ממה שנספר.', ' Some foods lack values, so more was eaten than counted.') : ''}`, chips: go };
  }
  if (!meals.length) return { text: t('היום עוד לא נרשם אוכל.', 'No food logged today yet.'), chips: [chip('go', '/nutrition', t('ליומן', 'Open diary'))] };
  return { text: `${hide ? '' : t(`${pair(have.kcal, m?.kcal)} קק״ל. `, `${pair(have.kcal, m?.kcal)} kcal. `)}${t(`חלבון ${pair(have.protein, m?.protein)} ג׳, פחמימות ${pair(have.carbs, m?.carbs)} ג׳, שומן ${pair(have.fat, m?.fat)} ג׳.`, `Protein ${pair(have.protein, m?.protein)} g, carbs ${pair(have.carbs, m?.carbs)} g, fat ${pair(have.fat, m?.fat)} g.`)}`, details: `${t(`לפי ${meals.length} ארוחות שנרשמו.`, `From ${meals.length} logged meals.`)}${meals.some((x) => x.items.some((i) => i.estimated)) ? t(' חלק מהערכים משוערים.', ' Some values are estimates.') : ''}`, chips: [chip('go', '/nutrition', t('ליומן', 'Open diary'))] };
}
export async function answerCompare(env: Env): Promise<Reply> {
  const d = today(); const go = chip('go', '/nutrition/targets', t('למסך היעדים', 'Open targets')); const c = compareGoals({ profile: env.profile, body: await range('body', addDays(d, -400), d), today: d, calibration: calibrationOf(activeTarget(await all('nutritionTarget'), env.profile, d)) }); const e = c.eligibility;
  if (e.status === 'track_only') return { text: tl(CARE_TEXT[e.care[0]!]), chips: [go] };
  if (e.status === 'incomplete' || !c.expenditure) { const M = { birth: t('תאריך לידה', 'date of birth'), height: t('גובה', 'height'), weight: t('שקילה', 'a weigh-in'), weight_stale: t('שקילה עדכנית', 'a recent weigh-in'), check_numbers: t('בדיקה של הגובה והמשקל', 'a check of height and weight') }; return { text: t(`כדי לחשב חסר: ${e.missing.map((m) => M[m]).join(', ')}.`, `To calculate, this is missing: ${e.missing.map((m) => M[m]).join(', ')}.`), chips: [go] }; }
  const by = (g: GoalOption['goal']) => c.options.find((o) => o.goal === g)!; const G = { lose: t('ירידה', 'Losing'), maintain: t('ניטרלי', 'Neutral'), gain: t('מסה', 'Gaining') }; const k = (o: GoalOption) => num(o.target.macros.kcal); const sign = (n: number) => isolate(`${n > 0 ? '+' : ''}${num(n)}`); const gain = by('gain'), keep = by('maintain');
  const row = (o: GoalOption) => (o.available ? t(`**${G[o.goal]}:** ${k(o)} קק״ל${o.goal === 'maintain' ? '' : ` (${sign(o.change)})`}, חלבון ${Math.round(o.target.macros.protein)} ג׳`, `**${G[o.goal]}:** ${k(o)} kcal${o.goal === 'maintain' ? '' : ` (${sign(o.change)})`}, protein ${Math.round(o.target.macros.protein)} g`) : `**${G[o.goal]}:** ${tl(o.conflicts[0]!.text)}`);
  return { text: `${row(gain)}\n${row(keep)}\n${t('זו הערכה. היעד שלך לא השתנה.', 'An estimate. Your target was not changed.')}`, chips: [go, src('energy')],
    details: [row(by('lose')), t(`ההוצאה היומית מוערכת ב־${num(Math.round(c.expenditure.range.low / 50) * 50)}–${num(Math.round(c.expenditure.range.high / 50) * 50)} קק״ל, לפי ${w(c.weight!.kg)} מ־${fmtDate(c.weight!.date)}, גיל, גובה ופעילות.`, `Daily expenditure is estimated at ${num(Math.round(c.expenditure.range.low / 50) * 50)}–${num(Math.round(c.expenditure.range.high / 50) * 50)} kcal, from ${w(c.weight!.kg)} on ${fmtDate(c.weight!.date)}, age, height and activity.`), t(`קצב צפוי במסה: כ־${gain.weeklyKg} ק״ג בשבוע בהתחלה.`, `Expected pace when gaining: about ${gain.weeklyKg} kg a week at first.`), ...gain.conflicts.map((x) => tl(x.text))].join('\n') };
}
