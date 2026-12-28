/**
 * The on-device coach. Deterministic, instant and offline: it understands logging, corrections and questions about the
 * user's own data, and asks one short question when something is ambiguous. Anything it does not understand returns
 * null and may go to the AI layer. Nothing here ever invents a weight.
 */
import type { ChatMessage, LibraryExercise, Muscle, ProgramItem, SessionItem, SetLog } from '../../shared/model';
import { alternativesFor, localName } from '../../shared/engine/planner';
import { type Fix, type Intent, type SetSpec, normalize, parse, parseAsk, target } from '../../shared/engine/parse';
import { type SetRow, toDate, weekStart } from '../../shared/engine/util';
import { byA, byB, get, getKv, patch, put, setKv } from '../lib/db';
import { DEFAULT_PROFILE } from '../lib/app';
import { fmtDate, fromUnit, getLang, getUnits, hm, t, tl, w } from '../lib/i18n';
import { refreshInsights } from '../lib/insights';
import { type Active, type NextLoad, activeSession, addExercise, brief, deleteSet, editItems, finishWorkout, logSet, startWorkout, swapExercise, updateItem } from '../lib/training';
import { stopRest } from '../lib/rest-timer';
import { answerAdvice, answerCompare, answerImprove, answerRecord, answerFeel, answerPrevious, answerReps, answerRest, answerSleep, answerStuck, answerToday, answerVolume, answerWarmup, answerWeek } from './answers';
import { type Share, applyShares, portion, textMeal } from './food';
import { atomic, getOp, lastOp, pendingKey, run, toggleOp } from './ops';
import { type Env, type Live, byMuscle, currentItem, doubt, exName, exposureText, findItems, live, openItem, planned, repsText, setText } from './state';

export type Chip = ChatMessage['chips'][number];
/** kinds: op (recorded, tap to undo or edit) · go (open a screen) · src (source) · rec (approval card) · scan (meal draft) · week (temporary plan) · ai (ask the AI) */
export const chip = (kind: 'op' | 'go' | 'src' | 'rec' | 'scan' | 'week' | 'ai', ref: string, label: string): Chip => ({ kind, ref: ref.slice(0, 120), label: label.slice(0, 200) });
export interface Option { label: string; cmd: Cmd }
export interface Pending { id: string; /** What a typed answer completes. */ need: 'exercise' | 'weight' | 'choice'; cmd?: Cmd; options: Option[] }
export interface Reply { text: string; /** Shown behind "more". */ details?: string; chips?: Chip[]; ask?: Omit<Pending, 'id'> }

export type Log = Extract<Intent, { type: 'log' }>;
interface Edit { set: string; weight: number | null; reps: number | null; repsMax?: number | null; partials?: number }
export type Question = 'stuck' | 'previous' | 'reps' | 'advice' | 'rest' | 'warmup' | 'record';
export type Cmd =
  | { do: 'log'; log: Log; item: string | null; exercise: string | null; sure?: boolean } | { do: 'weight'; item: string; kg: number }
  | { do: 'fix'; edits: Edit[]; parts?: Fix[] } | { do: 'delete'; ids: string[] }
  | { do: 'start'; day: string | null } | { do: 'plan'; items: ProgramItem[]; name: string; /** Condensed workouts still planned for this week. */ left: number } | { do: 'open' } | { do: 'light' } | { do: 'finish' }
  | { do: 'swap'; item: string; to: string } | { do: 'skip'; item: string } | { do: 'add'; exercise: string }
  | { do: 'sleep'; minutes: number; feel: boolean } | { do: 'feel'; level: 'good' | 'ok' | 'bad' }
  | { do: 'like'; exercise: string; like: boolean } | { do: 'reps'; min: number; max: number }
  | { do: 'undo'; op: string } | { do: 'ask'; q: Question; exercise: string } | { do: 'week'; slots: number }
  | { do: 'part'; scan: string; shares: Share[] } | { do: 'body'; kg: number } | { do: 'next_load'; item: string; kg: number } | { do: 'none' };

const lb = (kg: number) => fromUnit(kg);
const pick = (items: SessionItem[], env: Env, cmd: (i: SessionItem) => Cmd): Option[] => items.slice(0, 5).map((i) => ({ label: exName(env.ex(i.exerciseId)), cmd: cmd(i) }));
const which = (text: string, options: Option[], cmd?: Cmd): Reply => ({ text, ask: { need: cmd ? 'exercise' : 'choice', cmd, options } });
const noWorkout = (): Reply => ({ text: t('אין אימון פתוח כרגע.', 'There is no open workout right now.'), ask: { need: 'choice', options: [{ label: t('להתחיל אימון', 'Start workout'), cmd: { do: 'start', day: null } }] } });

/* ------------------------------------------------------------------ route */
/** Handles a typed message on the device, or returns null when it is not something this layer understands. */
export async function device(text: string, op: string, env: Env): Promise<Reply | null> {
  const pending = (await getKv<Pending>(pendingKey(env.conv))) ?? null; const ask = parseAsk(text, env.aliases), intent = parse(text, env.aliases, getUnits());
  if (pending) { const r = await answerPending(text, pending, ask || intent ? { ask: !!ask, intent } : null, op, env); if (r) return r; }
  if (ask) return onAsk(ask, text, op, env);
  if (intent) return onIntent(intent, op, env);
  return loneNumber(text, env);
}
const YES = /^(?:כן|יאללה|בסדר|אוקיי?|מאשר(?:ת)?|yes|yep|ok(?:ay)?|sure)$/, NO = /^(?:לא|עזוב|עזבי|לא משנה|תעזוב|no|nope|never ?mind|cancel)$/;
async function answerPending(text: string, p: Pending, other: { ask: boolean; intent: Intent | null } | null, op: string, env: Env): Promise<Reply | null> {
  const n = normalize(text); if (NO.test(n)) return { text: t('בסדר, לא נרשם כלום.', 'Fine, nothing was recorded.') };
  const hit = p.options.find((o) => normalize(o.label) === n) ?? (YES.test(n) && p.options.length === 1 ? p.options[0] : undefined); if (hit) return exec(hit.cmd, op, env);
  if (p.need === 'weight' && p.cmd?.do === 'weight') { const m = n.match(/^(?:ב ?|היה |זה היה )?(\d+(?:\.\d+)?)(?: ?(?:קג|קילו|kg|lb))?$/); if (m) { const kg = /lb/.test(n) || (getUnits() === 'lb' && !/קג|קילו|kg/.test(n)) ? lb(+m[1]!) : +m[1]!; return exec({ ...p.cmd, kg }, op, env); } }
  // A set without a name can't settle which exercise the one before it was for, and must not land on the wrong one.
  if (p.need === 'exercise' && p.cmd?.do === 'log' && other?.intent?.type === 'log' && !other.ask) { const i = other.intent; if (!i.exercise && !i.ambiguous.length && !i.muscles.length) return which(t('עוד לא רשמתי את הסט הקודם, כי לא ידוע לאיזה תרגיל. לאיזה מהם?', 'The previous set isn’t logged yet, because the exercise is unknown. Which one was it?'), p.options, p.cmd); }
  // A complete new instruction replaces the open question.
  if (other?.ask || (other?.intent && !(other.intent.type === 'log' && !other.intent.reps.length))) return null;
  if (p.need === 'exercise' && p.cmd) {
    const x = target(text, env.aliases); const l = await live(); const items = l ? findItems(l.session.items.filter((i) => !i.skipped), x, env.ex) : [];
    if (p.cmd.do === 'log') { if (items.length === 1) return exec({ ...p.cmd, item: items[0]!.id, exercise: items[0]!.exerciseId }, op, env); if (items.length > 1) return which(t('איזה מהם?', 'Which one?'), pick(items, env, (i) => ({ ...(p.cmd as Extract<Cmd, { do: 'log' }>), item: i.id, exercise: i.exerciseId })), p.cmd); }
    const id = x.ids.length === 1 ? x.ids[0]! : null;
    if (id) return exec(p.cmd.do === 'log' ? { ...p.cmd, item: null, exercise: id } : p.cmd.do === 'ask' ? { ...p.cmd, exercise: id } : p.cmd, op, env);
    const list = x.ids.length ? x.ids.flatMap((i) => env.ex(i) ?? []) : byMuscle(env.library, x.muscles).slice(0, 5);
    if (list.length) return which(t('איזה תרגיל בדיוק?', 'Which exercise exactly?'), list.slice(0, 5).map((e) => ({ label: tl(e.name), cmd: { ...p.cmd!, exercise: e.id, ...(p.cmd!.do === 'log' ? { item: null } : {}) } as Cmd })), p.cmd);
  }
  return null;
}
async function loneNumber(text: string, env: Env): Promise<Reply | null> {
  const n = normalize(text); if (!/^\d+(?:\.5)?$/.test(n)) return null; const l = await live(); if (!l) return null;
  const v = Number(n), spec: SetSpec = { reps: Math.floor(v), repsMax: null, partials: v % 1 ? 1 : 0 }; const s = l.last; const item = s && l.session.items.find((i) => i.id === s.itemId);
  if (!item || s.weight === null || v > 40) return { text: t(`${n} זה משקל או חזרות? אפשר לכתוב למשל ״60 ל־8״.`, `Is ${n} a load or reps? Write it like “60 for 8”.`) };
  return { text: t(`${repsText(spec)} חזרות ב${exName(env.ex(item.exerciseId))}, ${w(s.weight)}?`, `${repsText(spec)} reps of ${exName(env.ex(item.exerciseId))} at ${w(s.weight)}?`), ask: { need: 'choice', options: [{ label: t('כן, לרשום', 'Yes, log it'), cmd: { do: 'log', item: item.id, exercise: item.exerciseId, sure: true, log: blank({ weight: s.weight, sets: [spec], load: s.load === 'bodyweight' ? null : s.load }) } }] } };
}
export const blank = (o: Partial<Log>): Log => { const sets = o.sets ?? []; return { type: 'log', exercise: null, ambiguous: [], muscles: [], weight: null, partials: 0, side: 'both', rir: null, failure: false, warmup: false, eachSide: false, load: null, again: false, approx: false, ...o, sets, reps: sets.map((s) => s.reps) }; };

async function onIntent(i: Intent, op: string, env: Env): Promise<Reply | null> {
  switch (i.type) {
    case 'log': return onLog(i, op, env);
    case 'edit': return onEdit(i, op, env);
    case 'undo': return onUndo();
    case 'next': return onNext(env);
    case 'start': return onStart();
    case 'finish': return onFinish();
    case 'previous': return onPrevious(i, env);
    case 'sleep': return answerSleep(i.minutes, env);
    case 'body': return onBody(i.kg, op);
    case 'water': { await run(op, t(`${i.ml} מ״ל מים`, `${i.ml} ml water`), [], async () => { await put('water', `${op}-w`, { date: toDate(Date.now()), ml: i.ml, at: Date.now() }); return [{ type: 'water', id: `${op}-w` }]; }); return { text: t(`נרשמו ${i.ml} מ״ל מים.`, `Logged ${i.ml} ml of water.`), chips: [chip('op', op, t(`${i.ml} מ״ל מים`, `${i.ml} ml water`))] }; }
    case 'food': return textMeal(i.items, op, env);
  }
}
async function onAsk(a: NonNullable<ReturnType<typeof parseAsk>>, text: string, op: string, env: Env): Promise<Reply | null> {
  switch (a.type) {
    case 'pain': return onPain(a, env);
    case 'correct': return onCorrect(a.parts, op, env);
    case 'delete_set': return onDelete(op, env);
    case 'swap': return onSwap(a, op, env);
    case 'skip': return onSkip(a, op, env);
    case 'add': return a.ids.length === 1 ? exec({ do: 'add', exercise: a.ids[0]! }, op, env) : which(t('איזה תרגיל להוסיף?', 'Which exercise to add?'), a.ids.slice(0, 5).map((id) => ({ label: exName(env.ex(id)), cmd: { do: 'add', exercise: id } })));
    case 'why_stuck': return question('stuck', a, env);
    case 'why_reps': return question('reps', a, env);
    case 'advice': return question('advice', a, env);
    case 'rest': return question('rest', a, env);
    case 'record': return question('record', a, env);
    case 'short': { const p = await planned(); if ((await live()) || !p) return answerFeel('ok', env); return { text: t(`אפשר גרסה קצרה של ${localName(p.day.name, getLang())}. מה שלא ייכנס לא נחשב פספוס.`, `A short version of ${localName(p.day.name, getLang())} works. Leaving things out is not a miss.`), ask: { need: 'choice', options: [{ label: t('להתחיל גרסה קצרה', 'Start the short version'), cmd: { do: 'light' } }, { label: t('את כל האימון', 'The full workout'), cmd: { do: 'start', day: p.day.id } }] } }; }
    case 'improve': return answerImprove(env);
    case 'feel': return exec({ do: 'feel', level: a.level }, op, env);
    case 'warmup': return question('warmup', a, env);
    case 'volume': return answerVolume(a.muscles.length ? a.muscles : a.ids.flatMap((id) => env.ex(id)?.primary[0] ?? []), env);
    case 'week': return answerWeek(a.days, false, env);
    case 'missed': { const p = await planned(); return p ? { text: t(`אין צורך להשלים. התוכנית היא תור, והאימון הבא הוא עדיין ${localName(p.day.name, getLang())}.`, `Nothing to make up. The program is a queue, and ${localName(p.day.name, getLang())} is still next.`), ask: { need: 'choice', options: [{ label: t('להתחיל אותו', 'Start it'), cmd: { do: 'start', day: p.day.id } }, { label: t('נשארו לי יומיים השבוע', 'I have two days left this week'), cmd: { do: 'week', slots: 2 } }] } } : noWorkout(); }
    case 'compare_goals': return answerCompare(env);
    case 'today_food': return answerToday(env, a.left);
    case 'nudge': return onNudge(a, op, env);
    case 'load_feel': return onFeel(a.heavy, env);
    case 'portion': return portion(a.parts, text, op, env);
    case 'prefer': return onPrefer(a.ids, a.like, env);
    case 'prefer_reps': return { text: t(`לזכור ${a.min}–${a.max} חזרות כהעדפה שלך? זה משפיע על הצעות חדשות. התוכנית הקיימת לא משתנה.`, `Remember ${a.min}–${a.max} reps as your preference? It affects new suggestions; the current program stays as it is.`), ask: { need: 'choice', options: [{ label: t('לזכור', 'Remember'), cmd: { do: 'reps', min: a.min, max: a.max } }] } };
    case 'help': return help();
  }
}
export const help = (): Reply => ({ text: t('אפשר לכתוב כמו שמדברים:\n• ״115 ל־5״, ״גם השני 5״, ״לא, 110״\n• ״כמה עשיתי בפעם שעברה?״\n• ״יש לי רק יומיים השבוע״\n• ״למה אני תקוע ביד קדמית?״\n• ״ישנתי ארבע שעות״', 'Write the way you talk:\n• “115 for 5”, “same again”, “no, 110”\n• “What did I do last time?”\n• “I only have two days this week”\n• “Why am I stuck on curls?”\n• “I slept four hours”') });

/** Resolves which exercise a question is about: named, in hand, or asked. */
async function question(q: Question, a: { ids: string[]; muscles: Muscle[] }, env: Env): Promise<Reply> {
  const l = await live(); const cmd = (exercise: string): Cmd => ({ do: 'ask', q, exercise });
  if (!a.ids.length && !a.muscles.length) {
    const cur = l && currentItem(l) ? currentItem(l) : null; const recent = cur ?? (l?.last ? l.session.items.find((i) => i.id === l.last!.itemId) : null); if (recent) return answer(q, recent.exerciseId, env);
    if (q === 'reps') return answerReps(null, env);
    const p = await planned(); return which(t('באיזה תרגיל?', 'Which exercise?'), (p?.day.items ?? []).filter((i) => env.ex(i.exerciseId)?.pattern !== 'mobility').slice(0, 4).map((i) => ({ label: exName(env.ex(i.exerciseId)), cmd: cmd(i.exerciseId) })), cmd(''));
  }
  // A muscle name points at whatever is really trained for it.
  if (a.muscles.length || a.ids.length > 1) {
    const pool = a.muscles.length ? byMuscle(env.library, a.muscles) : a.ids.flatMap((id) => env.ex(id) ?? []); const n = await Promise.all(pool.map(async (e) => ({ e, n: new Set((await byA('set', e.id)).filter((s) => s.kind === 'work').map((s) => s.sessionId)).size })));
    const seen = n.filter((x) => x.n).sort((x, y) => y.n - x.n); const inHand = l?.session.items.filter((i) => seen.some((x) => x.e.id === i.exerciseId)) ?? [];
    if (q !== 'stuck' && inHand.length === 1) return answer(q, inHand[0]!.exerciseId, env);
    if (seen[0] && (seen.length === 1 || seen[0].n >= 4 && seen[0].n >= 2 * seen[1]!.n)) return answer(q, seen[0].e.id, env);
    if (seen.length) return which(t('באיזה תרגיל?', 'Which exercise?'), seen.slice(0, 4).map((x) => ({ label: tl(x.e.name), cmd: cmd(x.e.id) })), cmd(''));
  }
  const id = a.ids[0]; return id ? answer(q, id, env) : { text: t('אין עדיין אימונים רשומים לשריר הזה.', 'No workouts are logged for that muscle yet.') };
}
const answer = (q: Question, id: string, env: Env): Promise<Reply> => ({ stuck: answerStuck, previous: answerPrevious, reps: answerReps, advice: answerAdvice, rest: answerRest, warmup: answerWarmup, record: answerRecord })[q](id, env);

/** "תעלה את המשקל בחמישה קילו": sets the load of the next set. The program and what was logged stay as they are. */
/** “Too heavy” without a number: offers one step down (or up) and changes nothing until it is chosen. */
async function onFeel(heavy: boolean, env: Env): Promise<Reply> {
  const l = await live(); if (!l) return noWorkout(); const item = currentItem(l); const e = item && env.ex(item.exerciseId); if (!item || !e) return { text: t('כל התרגילים הושלמו.', 'All exercises are done.') };
  const waiting = await getKv<NextLoad>('nextLoad'); const now = waiting?.item === item.id ? waiting.kg : l.sets.filter((s) => s.itemId === item.id && s.kind === 'work' && s.weight !== null).at(-1)?.weight ?? (await expected(l.session, item, env)); const step = (await brief(l.session, item, e, env.profile, env.ex)).increment;
  const to = now === null ? 0 : Math.round((now + (heavy ? -step : step)) * 100) / 100; if (now === null || to <= 0) return { text: heavy ? t('אפשר לבחור משקל קל יותר במסך האימון, או לכתוב למשל ״תוריד ל־20 קילו״.', 'Pick a lighter load on the workout screen, or write “lower to 20 kg”.') : t('אפשר לבחור משקל כבד יותר במסך האימון, או לכתוב למשל ״תעלה ל־20 קילו״.', 'Pick a heavier load on the workout screen, or write “raise to 20 kg”.') };
  return { text: t(`המשקל ב${exName(e)} הוא ${w(now)}. לשנות לסט הבא?`, `${exName(e)} is at ${w(now)}. Change it for the next set?`), ask: { need: 'choice', options: [{ label: heavy ? t(`להוריד ל־${w(to)}`, `Lower to ${w(to)}`) : t(`להעלות ל־${w(to)}`, `Raise to ${w(to)}`), cmd: { do: 'next_load', item: item.id, kg: to } }] } };
}
async function onNudge(a: { by: number | null; to: number | null; lb: boolean }, op: string, env: Env): Promise<Reply> {
  const l = await live(); if (!l) return noWorkout(); const item = currentItem(l); if (!item) return { text: t('כל התרגילים הושלמו.', 'All exercises are done.') };
  const kg = (n: number) => (a.lb || getUnits() === 'lb' ? lb(n) : n); const waiting = await getKv<NextLoad>('nextLoad'); const last = l.sets.filter((s) => s.itemId === item.id && s.kind === 'work' && s.weight !== null).at(-1);
  const now = waiting?.item === item.id ? waiting.kg : last?.weight ?? (await expected(l.session, item, env)); if (a.to === null && now === null) return { text: t('עוד אין משקל לתרגיל הזה, אז אין ממה להעלות. אפשר לכתוב למשל ״60 ל־8״.', 'There is no load for this exercise yet to change. Try “60 for 8”.') };
  const next = a.to !== null ? kg(a.to) : Math.round((now! + kg(a.by!)) * 100) / 100; if (next <= 0) return { text: t(`המשקל עכשיו ${w(now!)}, אז אי אפשר להוריד כל כך הרבה.`, `The load is ${w(now!)} now, so it can’t go down that far.`) };
  const r = await exec({ do: 'next_load', item: item.id, kg: next }, op, env); const jump = now ? (next - now) / now : 0;
  return { ...r, ...(jump > 0.1 ? { details: t(`זו עלייה של ${Math.round(jump * 100)}%. אם החזרות יורדות מתחת לטווח, אפשר לחזור למשקל הקודם.`, `That is ${Math.round(jump * 100)}% more. If the reps drop below the range, go back to the previous load.`) } : {}), ...(now !== null ? { ask: { need: 'choice' as const, options: [{ label: t(`להחזיר ל־${w(now)}`, `Back to ${w(now)}`), cmd: { do: 'next_load' as const, item: item.id, kg: now } }] } } : {}) };
}

/* ---------------------------------------------------------------- logging */
async function onLog(said: Log, op: string, env: Env): Promise<Reply> {
  const l = await live(); const done = await getOp(op); if (done) return { text: t(`כבר נרשם: ${done.label}.`, `Already logged: ${done.label}.`), chips: [chip('op', op, done.label)] };
  const set = await getKv<NextLoad>('nextLoad'); const i: Log = l && set && said.weight === null && !said.warmup && !said.exercise && !said.ambiguous.length && !said.muscles.length && currentItem(l)?.id === set.item ? { ...said, weight: set.kg } : said;
  const cmd = (item: SessionItem | null, exercise: string | null): Extract<Cmd, { do: 'log' }> => ({ do: 'log', log: i, item: item?.id ?? null, exercise: item?.exerciseId ?? exercise });
  const named = i.exercise || i.ambiguous.length || i.muscles.length; const ids = i.exercise ? [i.exercise] : i.ambiguous;
  if (!l) {
    if (i.again || (!i.weight && !named)) return noWorkout();
    if (!named) return which(t('באיזה תרגיל?', 'Which exercise?'), await suggestions(env, (id) => cmd(null, id)), cmd(null, ''));
    if (ids.length === 1 && !(i.muscles.length && byMuscle(env.library, i.muscles).length > 1 && !(await byA('set', ids[0]!)).length)) return exec(cmd(null, ids[0]!), op, env);
    return which(t('איזה תרגיל בדיוק?', 'Which exercise exactly?'), await known(ids.length > 1 ? ids.flatMap((x) => env.ex(x) ?? []) : byMuscle(env.library, i.muscles), (id) => cmd(null, id)), cmd(null, ''));
  }
  if (named) {
    const items = findItems(l.session.items.filter((x) => !x.skipped), { ids, muscles: i.muscles }, env.ex); const cur = currentItem(l); const lastId = l.last?.itemId;
    const chosen = items.length === 1 ? items[0]! : items.find((x) => x.id === cur?.id && x.id === lastId) ?? null;
    if (chosen) return i.again ? repeat(i, l, chosen, op, env) : exec(cmd(chosen, null), op, env);
    if (items.length > 1) return which(t('איזה מהם?', 'Which one?'), pick(items, env, (x) => cmd(x, null)), cmd(null, ''));
    if (ids.length === 1 && !i.again) return exec(cmd(null, ids[0]!), op, env);
    return which(t('איזה תרגיל בדיוק?', 'Which exercise exactly?'), await known(ids.length ? ids.flatMap((x) => env.ex(x) ?? []) : byMuscle(env.library, i.muscles), (id) => cmd(null, id)), cmd(null, ''));
  }
  const lastItem = l.last ? l.session.items.find((x) => x.id === l.last!.itemId) ?? null : null;
  if (i.again) return lastItem ? repeat(i, l, lastItem, op, env) : { text: t('עוד לא נרשם סט באימון הזה, אז אין על מה לחזור.', 'No set is logged in this workout yet, so there is nothing to repeat.') };
  const cur = currentItem(l); const complete = lastItem && cur?.id !== lastItem.id;
  if (!cur) return lastItem ? which(t('כל התרגילים הושלמו. לאיזה תרגיל לרשום?', 'All exercises are complete. Which one is this for?'), pick(l.session.items.filter((x) => !x.skipped), env, (x) => cmd(x, null)), cmd(null, '')) : which(t('באיזה תרגיל?', 'Which exercise?'), await suggestions(env, (id) => cmd(null, id)), cmd(null, ''));
  // The previous exercise just ended: the same load again could be an extra set there, so ask.
  if (complete && l.last!.weight !== null && (i.weight === null || Math.abs(i.weight - l.last!.weight) <= l.last!.weight * 0.1)) { const next = i.weight === null ? null : (await expected(l.session, cur, env)); if (next === null || i.weight === null || Math.abs(i.weight - next) > next * 0.1) return which(t('לאיזה תרגיל?', 'For which exercise?'), pick([lastItem!, cur], env, (x) => cmd(x, null)), cmd(null, '')); }
  // "6 כל יד" right after a set of the same exercise means the same, verified, load.
  if (i.weight === null && l.last && lastItem?.id === cur.id && l.last.weight !== null && l.last.certainty === 'exact' && l.last.kind === 'work') return repeat(i, l, cur, op, env);
  return exec(cmd(cur, null), op, env);
}
const known = async (list: LibraryExercise[], cmd: (id: string) => Cmd): Promise<Option[]> => { const n = await Promise.all(list.map(async (e) => ({ e, n: (await byA('set', e.id)).length }))); return n.sort((a, b) => b.n - a.n).slice(0, 4).map((x) => ({ label: tl(x.e.name), cmd: cmd(x.e.id) })); };
const suggestions = async (env: Env, cmd: (id: string) => Cmd): Promise<Option[]> => ((await planned())?.day.items ?? []).filter((i) => env.ex(i.exerciseId)?.pattern !== 'mobility').slice(0, 4).map((i) => ({ label: exName(env.ex(i.exerciseId)), cmd: cmd(i.exerciseId) }));
/** The load the person chose for this exercise today, else the suggested one. */
async function expected(session: Active, item: SessionItem, env: Env) { const e = env.ex(item.exerciseId); if (!e) return null; const b = await brief(session, item, e, env.profile, env.ex); return b.plan?.kg ?? b.advice.weight; }

/** "גם השני 5", "שש שוב": same exercise, side structure and load, but only while the context really is the same. */
async function repeat(i: Log, l: Live, item: SessionItem, op: string, env: Env): Promise<Reply> {
  const mine = l.sets.filter((s) => s.itemId === item.id && s.kind === (i.warmup ? 'warmup' : 'work')); const last = [...mine].sort((a, b) => b.order - a.order)[0]; const name = exName(env.ex(item.exerciseId));
  if (!last) return i.reps.length ? exec({ do: 'log', log: { ...i, again: false }, item: item.id, exercise: item.exerciseId }, op, env) : { text: t(`ב${name} עוד לא נרשם סט באימון הזה.`, `No ${name} set is logged in this workout yet.`) };
  const pair = last.side !== 'both' && mine.some((s) => s.side !== 'both' && s.side !== last.side && Math.abs(s.order - last.order) <= 1.001);
  const sets = i.sets.length ? i.sets : [{ reps: last.reps, repsMax: last.repsMax, partials: last.partials }]; const each = i.eachSide || (pair && i.side === 'both');
  const log: Log = { ...i, weight: i.weight ?? last.weight, sets, reps: sets.map((s) => s.reps), eachSide: each, side: each ? 'both' : i.side !== 'both' ? i.side : pair ? 'both' : last.side, load: i.load ?? (last.load === 'bodyweight' ? null : last.load), again: false, approx: i.approx || (i.weight === null && last.certainty === 'estimated') };
  const cmd: Cmd = { do: 'log', log, item: item.id, exercise: item.exerciseId, sure: true };
  const stale = Date.now() - last.at > 45 * 60_000, moved = item.machineId !== last.machineId, unsure = i.weight === null && last.weight !== null && last.certainty === 'unverified', gone = item.skipped || l.last?.itemId !== item.id;
  if (stale || moved || unsure || gone) {
    const why = moved ? t('המכונה הוחלפה מאז.', 'The machine has changed since.') : unsure ? t('המשקל הקודם לא אומת.', 'The previous load is not verified.') : stale ? t('עבר זמן מהסט הקודם.', 'It has been a while since the last set.') : t('מאז נרשם תרגיל אחר.', 'Another exercise was logged since.');
    const again: Cmd = moved ? { ...cmd, log: { ...log, weight: null } } : cmd; return { text: `${why} ${t(`לרשום ${name}, ${setText({ ...last, ...sets[0]!, side: 'both' })}?`, `Log ${name}, ${setText({ ...last, ...sets[0]!, side: 'both' })}?`)}`, ask: { need: 'choice', options: [{ label: moved ? t('כן, משקל אחר', 'Yes, different load') : t('כן, לרשום', 'Yes, log it'), cmd: again }] } };
  }
  return exec(cmd, op, env);
}

async function doLog(c: Extract<Cmd, { do: 'log' }>, op: string, env: Env): Promise<Reply> {
  const { log } = c; const e = c.exercise ? env.ex(c.exercise) : undefined; if (!e) return { text: t('התרגיל לא נמצא. כדאי לכתוב את השם שוב.', 'That exercise was not found. Try writing the name again.') };
  let l = await live(); const item0 = l && c.item ? l.session.items.find((i) => i.id === c.item) ?? null : l?.session.items.find((i) => i.exerciseId === e.id && !i.skipped) ?? null;
  if (log.maybe) {
    const { maybe, ...asReps } = log; const asLoad: Log = { ...asReps, weight: maybe.weight, sets: maybe.sets, reps: maybe.sets.map((s) => s.reps) };
    return { text: t(`המספר הראשון ב${tl(e.name)} הוא משקל או חזרות?`, `On ${tl(e.name)}, is the first number the load or reps?`), ask: { need: 'choice', options: [{ label: t(`משקל: ${w(maybe.weight)}, ${asLoad.reps.join(' ו-')} חזרות`, `Load: ${w(maybe.weight)}, ${asLoad.reps.join(' and ')} reps`), cmd: { ...c, log: asLoad } }, { label: t(`חזרות: ${asReps.reps.join(' ו-')}`, `Reps: ${asReps.reps.join(' and ')}`), cmd: { ...c, log: asReps } }] } };
  }
  // A slipped digit is cheaper to catch now than to find in a chart later.
  if (!c.sure && log.weight) {
    const past = (await byA('set', e.id)).filter((s) => s.kind === 'work' && s.weight && s.certainty === 'exact').map((s) => s.weight!); const top = past.length ? Math.max(...past) : null;
    if ((top && (log.weight > top * 2 || (!log.warmup && log.weight < Math.min(...past) * 0.25))) || (!top && log.weight > 500) || log.sets.some((s) => s.reps > 60)) return { text: top ? t(`${w(log.weight)}? השיא הרשום ב${tl(e.name)} הוא ${w(top)}.`, `${w(log.weight)}? Your logged best on ${tl(e.name)} is ${w(top)}.`) : t(`${w(log.weight)} × ${log.reps.join(', ')}, נכון?`, `${w(log.weight)} × ${log.reps.join(', ')}, right?`), ask: { need: 'choice', options: [{ label: t('נכון, לרשום', 'Correct, log it'), cmd: { ...c, sure: true } }] } };
  }
  const plan = l ? null : await planned(); const made: string[] = []; let itemId = item0?.id ?? ''; let opened: string | null = null;
  const both = log.eachSide && e.unilateral; const known = !!log.weight || (log.weight === 0) || e.load === 'bodyweight';
  const b0 = l && item0 ? await brief(l.session, item0, e, env.profile, env.ex) : null; const kind = log.warmup ? 'warmup' : 'work'; const warmed = l && item0 ? l.sets.filter((s) => s.itemId === item0.id && s.kind === 'warmup').length : 0;
  const restAfter = kind === 'work' ? b0?.rest : b0?.warmup[warmed + log.sets.length - 1]?.restSec;
  const { op: rec } = await run(op, () => label(), l ? [{ type: 'session', id: l.session.id }] : [], async () => {
    const refs: { type: 'session' | 'set'; id: string }[] = []; let ses = l?.session ?? null;
    if (!ses) { const day = plan?.day.items.some((i) => i.exerciseId === e.id) ? plan : null; const id = await startWorkout(day ?? { name: 'אימון חופשי|Open workout', items: [] }, env.profile.gymId); ses = (await activeSession())!; refs.push({ type: 'session', id }); opened = localName(ses.name, getLang()); itemId = ses.items.find((i) => i.exerciseId === e.id)?.id ?? ''; }
    if (!itemId) { itemId = await addExercise(ses.id, e, env.profile); ses = (await activeSession())!; }
    const item = ses.items.find((i) => i.id === itemId)!; let n = 0;
    for (const [k, s] of log.sets.entries()) for (const side of both ? (['right', 'left'] as const) : [log.side]) {
      const id = `${op}-${n++}`; const lastOne = k === log.sets.length - 1 && side !== 'right';
      await logSet(ses, item, { load: log.load ?? b0?.load ?? e.load }, {
        kind, weight: log.weight ?? (e.load === 'bodyweight' ? 0 : null), reps: s.reps, repsMax: s.repsMax, partials: s.partials, side, rir: log.failure ? 0 : log.rir, failure: log.failure,
        certainty: !known ? 'unverified' : log.approx ? 'estimated' : 'exact', ...(k ? { restSec: null } : {}),
      }, { id, autoRest: lastOne && env.prefs.restAutoStart ? (restAfter ?? null) : null });
      if (lastOne && kind === 'work') { const after = await live(); if (after && !currentItem(after)) await stopRest(); } // nothing left to rest for
      made.push(id); refs.push({ type: 'set', id });
    }
    return refs;
  }).catch((err) => { if (String(err).includes('Zod')) throw new Error('invalid'); throw err; });
  l = await live(); const item = l?.session.items.find((i) => i.id === itemId); const rows = (await Promise.all(rec.items.filter((x) => x.type === 'set').map((x) => get('set', x.id)))).filter(Boolean) as SetRow[]; const count = l && item ? l.done(item.id).length : 0;
  const text = [`${tl(e.name)}: ${exposureText(rows)}.`]; const d = rows[0] ? doubt(rows[0].certainty, rows[0].weight) : null;
  if (opened) text.push(t(`נפתח אימון: ${opened}.`, `Workout started: ${opened}.`));
  if (kind === 'work' && item) { const cmp = await compare(l!, item, rows, env); if (cmp) text.push(cmp); if (count < item.sets) text.push(t(`סט ${count} מתוך ${item.sets}.`, `Set ${count} of ${item.sets}.`)); else { const nx = openItem(l!, item.id); if (nx && count === item.sets) text.push(t(`הבא: ${exName(env.ex(nx.exerciseId))}.`, `Next: ${exName(env.ex(nx.exerciseId))}.`)); } }
  if (kind === 'warmup') text.push(t('נרשם כחימום.', 'Logged as a warm-up.'));
  const chips = [chip('op', op, rec.label)];
  if (d && rows[0]!.weight === null && item) {
    const chosen = b0?.plan?.kg ?? null, prev = chosen ?? b0?.last?.sets[0]?.weight ?? null; text.push(t('באיזה משקל?', 'What load?'));
    return { text: text.join(' '), chips, ask: { need: 'weight', cmd: { do: 'weight', item: item.id, kg: 0 }, options: prev ? [{ label: chosen ? t(`${w(prev)}, המשקל שנבחר`, `${w(prev)}, the load you chose`) : t(`${w(prev)}, כמו בפעם הקודמת`, `${w(prev)}, same as last time`), cmd: { do: 'weight', item: item.id, kg: prev } }] : [] } };
  }
  return { text: text.join(' '), chips };
  function label() { return `${tl(e!.name)} · ${log.weight === null ? '' : `${log.approx ? '~' : ''}${w(log.weight)} × `}${log.sets.map(repsText).join(', ')}${log.eachSide ? t(' לכל צד', ' each side') : ''}`; }
}
/** Set against set, same machine, both loads verified. Otherwise says why there is no comparison. */
async function compare(l: Live, item: SessionItem, rows: SetRow[], env: Env): Promise<string | null> {
  const e = env.ex(item.exerciseId)!; const b = await brief(l.session, item, e, env.profile, env.ex); const mine = l.done(item.id); const ids = new Set(rows.map((r) => r.id)); const k = mine.findIndex((x) => x.ids.some((id) => ids.has(id))); const now = mine[k]; if (!now) return null;
  if (!b.last) { const other = (await byA('set', item.exerciseId)).some((s) => s.kind === 'work' && s.machineId !== item.machineId); return other ? t('אין סט קודם באותה מכונה, אז אין השוואה.', 'No earlier set on this machine, so nothing to compare.') : null; }
  const prev = b.last.sets[k]; const when = fmtDate(b.last.date); if (!prev) return null; const raw = b.lastRaw.find((r) => prev.ids.includes(r.id))!; const was = setText({ ...raw, side: 'both', reps: prev.reps });
  if (now.weight === null) return null; if (prev.weight === null || prev.certainty !== 'exact' || now.certainty !== 'exact') return t(`בפעם הקודמת, ${when}: ${was}${doubt(prev.certainty, prev.weight) ? ` (${doubt(prev.certainty, prev.weight)})` : ''}. זו לא השוואה מדויקת.`, `Last time, ${when}: ${was}${doubt(prev.certainty, prev.weight) ? ` (${doubt(prev.certainty, prev.weight)})` : ''}. Not an exact comparison.`);
  if (raw.load !== rows[0]!.load || (raw.side === 'both') !== (rows[0]!.side === 'both')) return t(`בפעם הקודמת, ${when}, נרשם אחרת: ${was}.`, `Last time, ${when}, it was recorded differently: ${was}.`);
  const dr = now.reps - prev.reps; if (now.weight !== prev.weight) return t(`בפעם הקודמת, ${when}: ${was}.`, `Last time, ${when}: ${was}.`);
  return dr === 0 ? t(`כמו בפעם הקודמת, ${when}.`, `Same as last time, ${when}.`) : dr > 0 ? t(`${dr === 1 ? 'חזרה אחת' : `${dr} חזרות`} יותר מהפעם הקודמת, ${when}.`, `${dr} more than last time, ${when}.`) : t(`${dr === -1 ? 'חזרה אחת' : `${-dr} חזרות`} פחות מהפעם הקודמת, ${when}.`, `${-dr} fewer than last time, ${when}.`);
}

/* ------------------------------------------------------------ corrections */
/** The set (or left/right pair) that was logged last, in the open workout or one that ended today. */
export async function lastLogged(exercise?: string): Promise<{ rows: SetRow[]; session: Active; open: boolean } | null> {
  const open = await activeSession(); const list = open ? [open] : (await byA('session', toDate(Date.now()))).sort((a, b) => b.startedAt - a.startedAt);
  for (const session of list) { const sets = ((await byB('set', session.id)) as SetRow[]).filter((s) => !exercise || s.exerciseId === exercise).sort((a, b) => b.order - a.order); const s = sets[0]; if (!s) continue; const twin = s.side !== 'both' ? sets.find((x) => x.itemId === s.itemId && x.side !== 'both' && x.side !== s.side && s.order - x.order <= 1.001 && Math.abs(x.at - s.at) < 5000) : undefined; return { rows: twin ? [twin, s] : [s], session, open: session.status === 'active' }; }
  return null;
}
async function onEdit(i: Extract<Intent, { type: 'edit' }>, op: string, env: Env): Promise<Reply> {
  const l = await lastLogged(); if (!l) return { text: t('אין היום סט לתקן.', 'There is no set from today to correct.') };
  return exec({ do: 'fix', edits: l.rows.map((r) => ({ set: r.id, weight: i.weight, reps: i.reps, ...(i.reps !== null ? { repsMax: i.repsMax ?? null, partials: i.partials ?? 0 } : {}) })) }, op, env);
}
/** Nothing is written until every part is settled. `edits` holds the parts already resolved. */
async function onCorrect(parts: Fix[], op: string, env: Env, done: Edit[] = []): Promise<Reply> {
  const open = await activeSession(); const session = open ?? (await byA('session', toDate(Date.now()))).sort((a, b) => b.startedAt - a.startedAt)[0]; if (!session) return { text: t('אין היום אימון לתקן בו.', 'There is no workout from today to correct.') };
  const sets = ((await byB('set', session.id)) as SetRow[]).filter((s) => s.kind === 'work').sort((a, b) => a.order - b.order); const edits = [...done];
  for (const [n, p] of parts.entries()) {
    const items = findItems(session.items.filter((i) => sets.some((s) => s.itemId === i.id)), p, env.ex); const say = p.ids.length === 1 && !p.muscles.length ? exName(env.ex(p.ids[0]!)) : p.name.replace(/^ב/, '');
    if (!items.length) return { text: t(`לא נרשמו היום סטים של ${say}. לא שיניתי כלום.`, `No ${say} sets are logged today. Nothing was changed.`) };
    const make = (rows: SetRow[]): Edit[] => { const reps = p.reps ?? (p.unit === 'reps' || (p.unit === null && rows.every((r) => (r.weight ?? 0) > p.amount * 3) && p.amount <= 20 && Number.isInteger(p.amount)) ? p.amount : null); const weight = p.unit === 'reps' || (reps !== null && p.reps === null) ? null : p.amount; return rows.map((r) => ({ set: r.id, weight, reps, ...(reps !== null ? { repsMax: null, partials: 0 } : {}) })); };
    const rest = parts.slice(n + 1); const ask = (text: string, options: { label: string; rows: SetRow[] }[]): Reply => ({ text, ask: { need: 'choice', options: options.map((o) => ({ label: o.label, cmd: { do: 'fix', edits: [...edits, ...make(o.rows)], parts: rest } })) } });
    const amount = p.unit === 'reps' ? t(`${p.amount} חזרות`, `${p.amount} reps`) : w(p.amount); const of = (i: SessionItem) => sets.filter((s) => s.itemId === i.id);
    if (items.length > 1) return ask(t(`${amount} באיזה תרגיל?`, `${amount} for which exercise?`), items.slice(0, 5).map((i) => ({ label: `${exName(env.ex(i.exerciseId))} (${exposureText(of(i))})`.slice(0, 190), rows: of(i) })));
    const rows = of(items[0]!); const loads = new Set(rows.map((r) => r.weight)); const isReps = p.unit === 'reps' || p.reps !== null || make(rows)[0]!.reps !== null;
    // One load for every set: it is the exercise's load that was wrong. Otherwise the user picks the set.
    if (rows.length > 1 && (loads.size > 1 || (isReps && rows.some((r) => r.reps !== rows[0]!.reps)) )) return ask(t(`איזה סט ב${exName(env.ex(items[0]!.exerciseId))} לתקן ל־${amount}?`, `Which ${exName(env.ex(items[0]!.exerciseId))} set should be ${amount}?`), [...rows.slice(0, 4).map((r, k) => ({ label: t(`סט ${k + 1}: ${setText(r)}`, `Set ${k + 1}: ${setText(r)}`), rows: [r] })), { label: t('כל הסטים', 'All sets'), rows }]);
    edits.push(...make(rows));
  }
  return exec({ do: 'fix', edits }, op, env);
}
async function doFix(c: Extract<Cmd, { do: 'fix' }>, op: string, env: Env): Promise<Reply> {
  if (c.parts?.length) return onCorrect(c.parts, op, env, c.edits);
  const before = (await Promise.all(c.edits.map((x) => get('set', x.set)))).filter(Boolean) as SetRow[]; if (!before.length) return { text: t('הסט כבר לא קיים.', 'That set no longer exists.') };
  const lines: string[] = []; const names = new Map<string, SetRow[]>(); before.forEach((s) => names.set(s.exerciseId, [...(names.get(s.exerciseId) ?? []), s]));
  const next = (s: SetRow): Partial<SetLog> => { const x = c.edits.find((y) => y.set === s.id)!; return { ...(x.weight !== null ? { weight: x.weight, certainty: 'exact' as const } : {}), ...(x.reps !== null ? { reps: x.reps, repsMax: x.repsMax ?? null, partials: x.partials ?? 0 } : {}) }; };
  for (const [id, rows] of names) lines.push(`${exName(env.ex(id))}: ${exposureText(rows)} ← ${exposureText(rows.map((r) => ({ ...r, ...next(r) })))}`.replace(getLang() === 'en' ? ' ← ' : '\0', ' → '));
  if (before.every((s) => Object.entries(next(s)).every(([k, v]) => s[k as keyof SetRow] === v))) return { text: t('זה כבר מה שרשום.', 'That is already what is recorded.') };
  const label = t(`תיקון: ${lines.join('; ')}`, `Fix: ${lines.join('; ')}`); await run(op, label, before.map((s) => ({ type: 'set', id: s.id })), async () => { for (const s of before) await patch('set', s.id, next(s)); });
  return { text: `${t('תוקן.', 'Corrected.')}\n${lines.join('\n')}`, chips: [chip('op', op, t('תיקון', 'Correction'))] };
}
async function onDelete(op: string, env: Env): Promise<Reply> {
  const l = await lastLogged(); if (!l) return { text: t('אין היום סט למחוק.', 'There is no set from today to delete.') }; const name = exName(env.ex(l.rows[0]!.exerciseId));
  // A finished workout is history: deleting from it takes an explicit tap.
  if (!l.open) return { text: t(`האימון כבר הסתיים. למחוק ממנו את ${name}, ${exposureText(l.rows)}?`, `That workout is finished. Delete ${name}, ${exposureText(l.rows)} from it?`), ask: { need: 'choice', options: [{ label: t('למחוק', 'Delete'), cmd: { do: 'delete', ids: l.rows.map((r) => r.id) } }] } };
  return exec({ do: 'delete', ids: l.rows.map((r) => r.id) }, op, env);
}
async function onUndo(): Promise<Reply> {
  const o = await lastOp(); const l = await lastLogged();
  // Something newer was logged by hand: "undo" is then ambiguous.
  if (l?.open && l.rows.at(-1)!.at > (o?.at ?? 0) + 1500 && !o?.items.some((x) => x.id === l.rows[0]!.id)) return { text: t(`הדבר האחרון שנרשם הוא סט במסך האימון: ${exposureText(l.rows)}. למחוק אותו?`, `The last thing recorded is a set from the workout screen: ${exposureText(l.rows)}. Delete it?`), ask: { need: 'choice', options: [{ label: t('למחוק את הסט', 'Delete the set'), cmd: { do: 'delete', ids: l.rows.map((r) => r.id) } }, ...(o && Date.now() - o.at < 6 * 3_600_000 ? [{ label: t(`לבטל: ${o.label}`, `Undo: ${o.label}`).slice(0, 190), cmd: { do: 'undo' as const, op: o.id } }] : [])] } };
  if (!o || Date.now() - o.at > 24 * 3_600_000) return { text: t('אין פעולה אחרונה לבטל.', 'There is nothing recent to undo.') };
  return undone(o.id);
}
export async function undone(id: string): Promise<Reply> {
  const o = await getOp(id); const r = await toggleOp(id, true);
  return { text: r === 'ok' ? t(`בוטל: ${o!.label}.`, `Undone: ${o!.label}.`) : r === 'has_sets' ? t('כבר נרשמו סטים אחרי הפעולה הזו, אז היא לא בוטלה.', 'Sets were logged after this, so it was not undone.') : r === 'changed' ? t('הרשומה השתנתה מאז. לא ביטלתי, כדי לא לדרוס את השינוי.', 'That record has changed since. It was not undone, to keep the newer change.') : t('הפעולה הזו נעשתה במכשיר אחר או מזמן.', 'That action was made on another device or long ago.'), chips: r === 'ok' ? [chip('op', id, o!.label)] : [] };
}

/* ---------------------------------------------------------------- workout */
async function onNext(env: Env): Promise<Reply> {
  const l = await live(); if (!l) { const p = await planned(); return p ? { text: t(`האימון הבא: ${localName(p.day.name, getLang())}. ${p.day.items.map((i) => exName(env.ex(i.exerciseId))).join(', ')}.`, `Next workout: ${localName(p.day.name, getLang())}. ${p.day.items.map((i) => exName(env.ex(i.exerciseId))).join(', ')}.`), ask: { need: 'choice', options: [{ label: t('להתחיל אימון', 'Start workout'), cmd: { do: 'start', day: p.day.id } }] } } : noWorkout(); }
  const cur = currentItem(l); if (!cur) return { text: t('כל התרגילים הושלמו.', 'All exercises are done.'), ask: { need: 'choice', options: [{ label: t('לסיים אימון', 'Finish workout'), cmd: { do: 'finish' } }] } };
  const n = l.done(cur.id).length; const next = n ? openItem(l, cur.id) : cur; const show = next && next.id !== cur.id ? next : cur; const e = env.ex(show.exerciseId); if (!e) return { text: exName(undefined) }; const b = await brief(l.session, show, e, env.profile, env.ex);
  const plan = t(`${show.sets} סטים של ${show.repMin}–${show.repMax}${b.advice.weight ? `, ${w(b.advice.weight)}` : ''}`, `${show.sets} sets of ${show.repMin}–${show.repMax}${b.advice.weight ? ` at ${w(b.advice.weight)}` : ''}`);
  return { text: (show.id !== cur.id ? t(`נשאר עוד ב${exName(env.ex(cur.exerciseId))} (${n}/${cur.sets}). אחר כך `, `${exName(env.ex(cur.exerciseId))} first (${n}/${cur.sets}). Then `) : '') + `${tl(e.name)}: ${plan}.`, details: tl(b.advice.reason),
    ...(show.id !== cur.id ? { ask: { need: 'choice' as const, options: [{ label: t(`לעבור ל${tl(e.name)} עכשיו`, `Move to ${tl(e.name)} now`), cmd: { do: 'skip' as const, item: cur.id } }] } } : {}) };
}
async function onStart(): Promise<Reply> {
  const l = await live(); if (l) return { text: t(`כבר פתוח אימון: ${localName(l.session.name, getLang())}.`, `A workout is already open: ${localName(l.session.name, getLang())}.`), chips: [chip('go', '/workout', t('למסך האימון', 'Open workout'))] };
  const p = await planned(); if (!p) return { text: t('אין תוכנית פעילה.', 'No active program.'), chips: [chip('go', '/training', t('לבחור תוכנית', 'Choose a program'))], ask: { need: 'choice', options: [{ label: t('אימון חופשי', 'Open workout'), cmd: { do: 'open' } }] } };
  return { text: t(`הבא בתור: ${localName(p.day.name, getLang())}, ${p.day.items.length} תרגילים.`, `Next up: ${localName(p.day.name, getLang())}, ${p.day.items.length} exercises.`), ask: { need: 'choice', options: [{ label: t('להתחיל', 'Start'), cmd: { do: 'start', day: p.day.id } }, ...p.program.days.filter((d) => d.id !== p.day.id).slice(0, 3).map((d) => ({ label: localName(d.name, getLang()), cmd: { do: 'start' as const, day: d.id } })), { label: t('אימון חופשי', 'Open workout'), cmd: { do: 'open' } }] } };
}
async function onFinish(): Promise<Reply> {
  const l = await live(); if (!l) return noWorkout(); const left = l.session.items.filter((i) => !i.skipped && l.done(i.id).length < i.sets).length;
  return { text: !l.sets.length ? t('עוד לא נרשם אף סט. סיום ימחק את האימון הריק.', 'No sets are logged yet. Finishing removes the empty workout.') : left ? t(`${left} תרגילים לא הושלמו. לסיים בכל זאת?`, `${left} exercises are not complete. Finish anyway?`) : t(`${l.sets.filter((s) => s.kind === 'work').length} סטים נרשמו. לסיים?`, `${l.sets.filter((s) => s.kind === 'work').length} sets logged. Finish?`), ask: { need: 'choice', options: [{ label: t('לסיים אימון', 'Finish workout'), cmd: { do: 'finish' } }] } };
}
async function onSwap(a: { from: string[]; fromMuscles: Muscle[]; to: string[] }, op: string, env: Env): Promise<Reply> {
  const l = await live(); if (!l) return { ...noWorkout(), text: t('החלפה מתבצעת באימון פתוח. את התוכנית הקבועה עורכים במסך האימונים.', 'Swaps happen in an open workout. The program itself is edited in Training.') };
  const items = a.from.length || a.fromMuscles.length ? findItems(l.session.items, { ids: a.from, muscles: a.fromMuscles }, env.ex) : [currentItem(l) ?? l.session.items.at(-1)!].filter(Boolean);
  // "תחליף ל־X" names only the replacement.
  const only = !items.length && a.from.length && !a.to.length ? a.from : null; const item = only ? currentItem(l) : items[0]; const to = only ?? a.to; if (!item) return { text: t('התרגיל הזה לא נמצא באימון הפתוח.', 'That exercise is not in the open workout.') };
  if (items.length > 1) return which(t('איזה להחליף?', 'Swap which one?'), to.length === 1 ? pick(items, env, (i) => ({ do: 'swap', item: i.id, to: to[0]! })) : []);
  if (to.length === 1 && to[0] !== item.exerciseId) return exec({ do: 'swap', item: item.id, to: to[0]! }, op, env);
  const alts = to.length > 1 ? to.flatMap((id) => env.ex(id) ?? []) : alternativesFor(item.exerciseId, env.profile, env.library, 4);
  return which(t(`במקום ${exName(env.ex(item.exerciseId))}:`, `Instead of ${exName(env.ex(item.exerciseId))}:`), alts.slice(0, 4).map((e) => ({ label: tl(e.name), cmd: { do: 'swap', item: item.id, to: e.id } })));
}
async function onSkip(a: { ids: string[]; muscles: Muscle[] }, op: string, env: Env): Promise<Reply> {
  const l = await live(); if (!l) return noWorkout(); const open = l.session.items.filter((i) => !i.skipped); const items = a.ids.length || a.muscles.length ? findItems(open, a, env.ex) : [currentItem(l)].filter((x) => !!x);
  if (!items.length) return { text: t('אין על מה לדלג.', 'There is nothing to skip.') }; if (items.length > 1) return which(t('על איזה לדלג?', 'Skip which one?'), pick(items, env, (i) => ({ do: 'skip', item: i.id })));
  return exec({ do: 'skip', item: items[0]!.id }, op, env);
}
async function onPain(a: { urgent: boolean; ids: string[]; muscles: Muscle[] }, env: Env): Promise<Reply> {
  if (a.urgent) return { text: t('לעצור את האימון עכשיו. לחץ או כאב בחזה, קוצר נשימה חריג, עילפון או נימול פתאומי דורשים בדיקה רפואית דחופה. בישראל: מד״א 101.', 'Stop training now. Chest pressure or pain, unusual breathlessness, fainting or sudden numbness need urgent medical care. Call your local emergency number (101 in Israel).') };
  const l = await live(); const cur = l ? currentItem(l) : null; const text = t('לא להשלים את הסט בכוח. אם הכאב חד, מקרין או לא חולף, כדאי להיבדק לפני שמעמיסים שוב.', 'Don’t force the set. If the pain is sharp, radiating or lasting, get it checked before loading it again.');
  return cur ? { text, ask: { need: 'choice', options: [{ label: t(`לדלג על ${exName(env.ex(cur.exerciseId))}`, `Skip ${exName(env.ex(cur.exerciseId))}`), cmd: { do: 'skip', item: cur.id } }, ...alternativesFor(cur.exerciseId, env.profile, env.library, 2).map((e) => ({ label: t(`להחליף ל${tl(e.name)}`, `Swap to ${tl(e.name)}`), cmd: { do: 'swap' as const, item: cur.id, to: e.id } }))] } } : { text };
}

/* ------------------------------------------------------------------- rest */
async function onPrevious(i: Extract<Intent, { type: 'previous' }>, env: Env): Promise<Reply> { return i.exercise || i.muscles?.length || i.ambiguous?.length ? question('previous', { ids: i.exercise ? [i.exercise] : i.ambiguous ?? [], muscles: i.muscles ?? [] }, env) : (await live()) ? question('previous', { ids: [], muscles: [] }, env) : answerPrevious(null, env); }
async function onBody(kg: number, op: string): Promise<Reply> {
  const date = toDate(Date.now()); const old = (await byA('body', date))[0]; const id = old?.id ?? `${op}-b`; if (kg < 30 || kg > 350) return { text: t(`${kg} ק״ג לא נראה כמו משקל גוף.`, `${kg} kg does not look like a body weight.`) };
  await run(op, t(`משקל גוף ${w(kg)}`, `Body weight ${w(kg)}`), old ? [{ type: 'body', id }] : [], async () => { if (old) await patch('body', id, { weightKg: kg }); else await put('body', id, { date, weightKg: kg, fatPct: null, fatMethod: null, girths: {} }); return [{ type: 'body', id }]; });
  return { text: t(`נרשם: ${w(kg)}. שקילה בודדת לא משנה יעד, רק המגמה.`, `Logged: ${w(kg)}. One weigh-in changes no target, only the trend does.`), chips: [chip('op', op, t(`משקל גוף ${w(kg)}`, `Body weight ${w(kg)}`))] };
}
function onPrefer(ids: string[], like: boolean, env: Env): Reply {
  const list = ids.slice(0, 4).map((id) => ({ label: ids.length > 1 ? exName(env.ex(id)) : t('לזכור', 'Remember'), cmd: { do: 'like' as const, exercise: id, like } })); const name = ids.length === 1 ? exName(env.ex(ids[0]!)) : null;
  return { text: name ? (like ? t(`לסמן את ${name} כמועדף? הוא יקבל עדיפות בתוכניות חדשות.`, `Mark ${name} as a favourite? It gets priority in new programs.`) : t(`לא להציע יותר ${name}? התוכנית הקיימת לא משתנה.`, `Stop suggesting ${name}? The current program stays as it is.`)) : t('איזה תרגיל?', 'Which exercise?'), ask: { need: 'choice', options: list } };
}

/** Runs a command exactly once per `op` id and reports only what was really saved. */
export async function exec(c: Cmd, op: string, env: Env): Promise<Reply> {
  const saved = (text: string, label: string, more: Partial<Reply> = {}): Reply => ({ text, chips: [chip('op', op, label)], ...more });
  switch (c.do) {
    case 'none': return { text: t('בסדר.', 'OK.') };
    case 'next_load': { const l = await live(); const item = l?.session.items.find((x) => x.id === c.item); if (!l || !item) return noWorkout(); await setKv('nextLoad', { session: l.session.id, item: item.id, kg: c.kg, at: Date.now() } satisfies NextLoad); return { text: t(`הסט הבא ב${exName(env.ex(item.exerciseId))}: ${w(c.kg)}. עוד לא נרשם סט.`, `Next set of ${exName(env.ex(item.exerciseId))}: ${w(c.kg)}. Nothing is logged yet.`) }; }
    case 'log': { if (!c.exercise) return which(t('באיזה תרגיל?', 'Which exercise?'), await suggestions(env, (id) => ({ ...c, exercise: id })), c); if (!c.log.sets.length) return { text: t('כמה חזרות?', 'How many reps?') }; return doLog(c, op, env); }
    case 'weight': {
      const l = await live(); const rows = l?.sets.filter((s) => s.itemId === c.item && s.weight === null) ?? []; if (!rows.length) return { text: t('אין סט שחסר לו משקל.', 'No set is missing its load.') };
      return doFix({ do: 'fix', edits: rows.map((r) => ({ set: r.id, weight: c.kg, reps: null })) }, op, env);
    }
    case 'fix': return doFix(c, op, env);
    case 'delete': {
      const rows = (await Promise.all(c.ids.map((id) => get('set', id)))).filter(Boolean) as SetRow[]; const label = rows[0] ? `${exName(env.ex(rows[0].exerciseId))} · ${exposureText(rows)}` : ''; if (!rows.length) return { text: t('הסט כבר נמחק.', 'That set is already deleted.') };
      await run(op, t(`נמחק: ${label}`, `Deleted: ${label}`), rows.map((r) => ({ type: 'set', id: r.id })), async () => { for (const r of rows) await deleteSet(r.id); }); return saved(t(`נמחק: ${label}.`, `Deleted: ${label}.`), t(`מחיקה: ${label}`, `Deletion: ${label}`));
    }
    case 'start': case 'open': case 'plan': case 'light': {
      if (await activeSession()) return onStart(); const p = c.do === 'start' || c.do === 'light' ? await planned() : null; const day = p && (c.do === 'start' && c.day ? p.program.days.find((d) => d.id === c.day) : p.day); if ((c.do === 'start' || c.do === 'light') && !day) return onStart();
      const name = day ? localName(day.name, getLang()) : c.do === 'plan' ? localName(c.name, getLang()) : t('אימון חופשי', 'Open workout'); let id = '';
      await run(op, t(`אימון: ${name}`, `Workout: ${name}`), [], async () => {
        id = await startWorkout(day ? { program: p!.program, day } : c.do === 'plan' ? { name: c.name, items: c.items } : { name: 'אימון חופשי|Open workout', items: [] }, env.profile.gymId);
        // A lighter day trims this session only: one set fewer, and the last third is skipped.
        if (c.do === 'light') await editItems(id, (l) => l.map((x, n) => ({ ...x, sets: Math.max(1, x.sets - 1), skipped: n >= Math.max(3, Math.ceil(l.length * 0.67)) })));
        if (c.do === 'plan') await setKv('coach.week', { week: weekStart(toDate(Date.now())), left: c.left });
        return [{ type: 'session', id }];
      });
      const s = await activeSession(); return saved(c.do === 'light' ? t(`${name} נפתח בגרסה קצרה: סט אחד פחות בכל תרגיל, בלי התרגילים האחרונים. התוכנית לא השתנתה.`, `${name} opened as a short version: one set fewer each, without the last exercises. The program is unchanged.`) : t(`נפתח: ${name}. ${s?.items[0] ? `מתחילים ב${exName(env.ex(s.items[0].exerciseId))}.` : 'מוסיפים תרגילים תוך כדי.'}`, `Started: ${name}. ${s?.items[0] ? `First: ${exName(env.ex(s.items[0].exerciseId))}.` : 'Add exercises as you go.'}`), t(`אימון: ${name}`, `Workout: ${name}`), { chips: [chip('go', '/workout', t('למסך האימון', 'Open workout')), chip('op', op, t(`אימון: ${name}`, `Workout: ${name}`))] });
    }
    case 'finish': {
      const l = await live(); if (!l) return { text: t('האימון כבר הסתיים.', 'The workout is already finished.') }; let r = ''; await run(op, t('סיום אימון', 'Finished workout'), [{ type: 'session', id: l.session.id }], async () => { r = await finishWorkout(l.session.id); }); if (r === 'saved') void refreshInsights();
      return saved(r === 'discarded' ? t('האימון הריק נמחק.', 'The empty workout was removed.') : t(`נשמר. ${l.sets.filter((s) => s.kind === 'work').length} סטי עבודה.`, `Saved. ${l.sets.filter((s) => s.kind === 'work').length} work sets.`), t('סיום אימון', 'Finished workout'), r === 'saved' ? { chips: [chip('go', `/session/${l.session.id}`, t('סיכום', 'Summary')), chip('op', op, t('סיום אימון', 'Finished workout'))] } : {});
    }
    case 'swap': {
      const l = await live(); const item = l?.session.items.find((i) => i.id === c.item), e = env.ex(c.to); if (!l || !item || !e) return { text: t('התרגיל כבר לא באימון.', 'That exercise is no longer in the workout.') }; const label = t(`${tl(e.name)} במקום ${exName(env.ex(item.exerciseId))}`, `${tl(e.name)} instead of ${exName(env.ex(item.exerciseId))}`);
      await run(op, label, [{ type: 'session', id: l.session.id }], () => swapExercise(l.session.id, item.id, e, env.profile)); return saved(t(`${label}. רק באימון הזה.`, `${label}. This workout only.`), label);
    }
    case 'skip': {
      const l = await live(); const item = l?.session.items.find((i) => i.id === c.item); if (!l || !item) return { text: t('התרגיל כבר לא באימון.', 'That exercise is no longer in the workout.') }; const label = t(`דילוג על ${exName(env.ex(item.exerciseId))}`, `Skipped ${exName(env.ex(item.exerciseId))}`);
      await run(op, label, [{ type: 'session', id: l.session.id }], () => updateItem(l.session.id, item.id, { skipped: true })); const nx = await live().then((x) => x && currentItem(x)); return saved(`${label}.${nx ? t(` הבא: ${exName(env.ex(nx.exerciseId))}.`, ` Next: ${exName(env.ex(nx.exerciseId))}.`) : ''}`, label);
    }
    case 'add': {
      const l = await live(); const e = env.ex(c.exercise); if (!l) return noWorkout(); if (!e) return { text: t('התרגיל לא נמצא.', 'Exercise not found.') }; const label = t(`נוסף: ${tl(e.name)}`, `Added: ${tl(e.name)}`); await run(op, label, [{ type: 'session', id: l.session.id }], async () => { await addExercise(l.session.id, e, env.profile); }); return saved(t(`${label}. רק לאימון הזה.`, `${label}. This workout only.`), label);
    }
    case 'sleep': {
      const date = toDate(Date.now()); const old = (await byA('sleep', date)).sort((a, b) => b.minutes - a.minutes)[0]; const id = old?.id ?? `${op}-s`; const label = t(`שינה ${hm(c.minutes)}`, `Sleep ${hm(c.minutes)}`);
      await run(op, label, old ? [{ type: 'sleep', id }] : [], async () => { if (old) await patch('sleep', id, { minutes: c.minutes, asleepKnown: true }); else await put('sleep', id, { date, bedAt: null, wakeAt: null, minutes: c.minutes, quality: null, asleepKnown: true, inBedMinutes: null, tz: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' }); return [{ type: 'sleep', id }]; });
      const more = c.feel ? await answerSleep(c.minutes, env, true) : null; return { ...saved(t(`נרשמו ${hm(c.minutes)} שעות שינה.`, `Logged ${hm(c.minutes)} of sleep.`) + (more ? ` ${more.text}` : ''), label), ask: more?.ask };
    }
    case 'body': return onBody(c.kg, op);
    case 'feel': return answerFeel(c.level, env);
    case 'week': return answerWeek(c.slots, true, env);
    case 'like': {
      const e = env.ex(c.exercise); if (!e) return { text: t('התרגיל לא נמצא.', 'Exercise not found.') }; const label = c.like ? t(`מועדף: ${tl(e.name)}`, `Favourite: ${tl(e.name)}`) : t(`לא להציע: ${tl(e.name)}`, `Don’t suggest: ${tl(e.name)}`);
      await profileOp(op, label, (p) => ({ favorites: c.like ? [...new Set([...p.favorites, e.id])] : p.favorites.filter((x) => x !== e.id), dislikes: c.like ? p.dislikes.filter((x) => x !== e.id) : [...new Set([...p.dislikes, e.id])] })); return saved(t('נשמר. אפשר לראות ולתקן ב״מה המאמן יודע עליי״.', 'Saved. See or change it in “What the coach knows”.'), label);
    }
    case 'reps': { const label = t(`העדפה: ${c.min}–${c.max} חזרות`, `Preference: ${c.min}–${c.max} reps`); await profileOp(op, label, (p) => ({ principles: { ...p.principles, repMin: c.min, repMax: c.max } })); return saved(t('נשמר. התוכנית הקיימת לא השתנתה.', 'Saved. The current program was not changed.'), label); }
    case 'undo': return undone(c.op);
    case 'ask': return c.exercise ? answer(c.q, c.exercise, env) : question(c.q, { ids: [], muscles: [] }, env);
    case 'part': return applyShares(c.scan, c.shares, op, env);
  }
}
/** Preferences are only ever changed by an explicit tap, and each change can be undone. */
export async function profileOp(op: string, label: string, change: (p: typeof DEFAULT_PROFILE) => Partial<typeof DEFAULT_PROFILE>) {
  return run(op, label, [{ type: 'profile', id: 'profile' }], async () => { const p = await get('profile', 'profile'); if (p) await patch('profile', 'profile', change(p)); else await put('profile', 'profile', { ...DEFAULT_PROFILE, ...change(DEFAULT_PROFILE) }); });
}
export const setPending = (conv: string, p: Pending | null) => setKv(pendingKey(conv), p);
/** Takes the open question off the table, so two quick taps cannot both answer it. */
export const claimPending = (conv: string, id: string, option: number) => atomic(async () => { const p = await getKv<Pending>(pendingKey(conv)); if (!p || p.id !== id || !p.options[option]) return null; await setKv(pendingKey(conv), null); return p.options[option]!; });
