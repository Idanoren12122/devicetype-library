import { Fragment, type ReactNode, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { loadThreshold } from '../../shared/engine/progression';
import { type WarmupSet, planWarmup } from '../../shared/engine/warmup';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Check, ChevronDown, Copy, Ellipsis, MessageCircle, Pause, Play, Plus, SlidersHorizontal, Undo2, X } from 'lucide-react';
import type { SessionItem, SetLog } from '../../shared/model';
import { records } from '../../shared/engine/analytics';
import { localName } from '../../shared/engine/planner';
import { pairSets, type SetRow } from '../../shared/engine/util';
import { isTimed } from '../../shared/content/flags';
import { useApp } from '../lib/app';
import { byB, get, getKv, patch, put, remove, setKv } from '../lib/db';
import { clock, fmtDate, getLang, t, tl, unitName, w, wNum } from '../lib/i18n';
import { refreshInsights } from '../lib/insights';
import { adjustRest, beginSet, togglePause, useRest, useWakeLock } from '../lib/rest-timer';
import { type Active, type Brief, type Focus, type NextLoad, type Row, activeSession, addExercise, brief, deleteSet, deleteWorkout, editItems, finishWorkout, logSet, orderInProgram, restoreSet, savePlan, swapExercise, swapInProgram, uid, updateItem } from '../lib/training';
import { iso } from '../ui/bidi';
import { Confirm, Field, Forward, Num, NumInput, Seg, Sheet, Stepper, StringLine, Toaster, WeightStepper, toast } from '../ui/kit';
import { HowTo } from '../ui/HowTo';
import { ExercisePicker } from './ExercisePicker';
import { MachineSheet } from './MachineSheet';
import { PlateCalc } from './PlateCalc';
import { SessionSummary } from './SessionSummary';

const CoachSheet = lazy(() => import('../coach/InWorkout').then((m) => ({ default: m.CoachSheet })));
type SheetName = null | 'menu' | 'add' | 'swap' | 'finish' | 'discard' | 'machine' | 'order' | 'coach' | 'plates' | 'note';
type Extra = Pick<SetLog, 'partials' | 'rir' | 'failure' | 'technique' | 'rom' | 'pain' | 'painNote' | 'note'>;
const NONE: Extra = { partials: 0, rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', note: '' };

export function RestBar() {
  const { rest, left, done, elapsed } = useRest(); if (!rest) return null;
  const p = done ? 1 : Math.min(1, Math.max(0, 1 - left / Math.max(1, rest.target))); const sag = Math.round(34 * (1 - p));
  return <div className={`rest${done ? ' done' : ''}`} aria-label={t('טיימר מנוחה', 'Rest timer')} role="timer">
    <div className="rest-line"><StringLine sag={sag} beat={done ? 'ready' : 'rest'} /></div>
    <span className="time"><Num>{done ? clock(elapsed) : clock(Math.ceil(left))}</Num></span>
    <div className="row rest-acts">{done ? <button className="btn small" onClick={() => void beginSet()}>{t('סיום מנוחה', 'End rest')}</button> : <><button className="icon-btn num" style={{ fontSize: '.84rem' }} aria-label={t('פחות 15 שניות', 'Minus 15 seconds')} onClick={() => void adjustRest(-15)}><bdi dir="ltr">−15</bdi></button><button className="icon-btn" aria-label={rest.pausedLeft === null ? t('השהיה', 'Pause') : t('המשך', 'Resume')} onClick={() => void togglePause()}>{rest.pausedLeft === null ? <Pause size={20} /> : <Play size={20} />}</button><button className="icon-btn num" style={{ fontSize: '.84rem' }} aria-label={t('עוד 15 שניות', 'Plus 15 seconds')} onClick={() => void adjustRest(15)}><bdi dir="ltr">+15</bdi></button><button className="btn small" onClick={() => void beginSet()}>{t('סיום מנוחה', 'End rest')}</button></>}</div>
  </div>;
}

const setText = (s: Pick<SetLog, 'weight' | 'reps' | 'repsMax' | 'partials' | 'load'>) => `${s.weight === null ? '?' : s.load === 'bodyweight' ? (s.weight ? `+${wNum(s.weight)}` : t('גוף', 'BW')) : wNum(s.weight)} × ${s.reps}${s.repsMax ? `–${s.repsMax}` : ''}${s.partials ? ` +${s.partials}` : ''}`;
/** The commas stay outside the numbers, or Hebrew glues one pair to the next. */
const inRow = (l: string[]) => l.map((x, i) => <Fragment key={i}>{i > 0 && ', '}<Num>{x}</Num></Fragment>);
const sideName = (s: SetLog['side']) => (s === 'left' ? t('שמאל', 'Left') : s === 'right' ? t('ימין', 'Right') : '');

export default function Workout() {
  const nav = useNavigate(); const session = useLiveQuery(activeSession); const [done, setDone] = useState<string | null>(null); useWakeLock();
  useEffect(() => { document.title = `${t('אימון', 'Workout')} · ${'Form'}`; }, []);
  useEffect(() => { if (session === null && !done) nav('/', { replace: true }); }, [session, done, nav]);
  if (done) return <SessionSummary id={done} fresh />;
  if (!session) return null; return <Live session={session} onDone={setDone} />;
}

function Live({ session, onDone }: { session: Active; onDone: (id: string) => void }) {
  const { ex, profile, prefs } = useApp(); const nav = useNavigate(); const sets = useLiveQuery(() => byB('set', session.id), [session.id]) ?? null;
  const [cur, setCur] = useState<string | null>(null); const [sheet, setSheet] = useState<SheetName>(null); const [elapsed, setElapsed] = useState(0);
  useEffect(() => { const f = () => setElapsed((Date.now() - session.startedAt) / 1000); f(); const i = setInterval(f, 1000); return () => clearInterval(i); }, [session.startedAt]);
  const workDone = (it: SessionItem) => (sets ? pairSets(sets.filter((s) => s.itemId === it.id) as SetRow[]).filter((p) => p.imbalance !== null || (sets.find((s) => s.id === p.ids[0])?.side ?? 'both') === 'both').length : 0);
  const firstOpen = session.items.find((i) => !i.skipped && workDone(i) < i.sets); const item = session.items.find((i) => i.id === cur) ?? (sets ? (firstOpen ?? session.items.at(-1)) : undefined);
  // Pin the exercise in view so it doesn't jump away the moment its last set is logged.
  useEffect(() => { if (!cur && item) setCur(item.id); }, [cur, item]);
  // The coach, and this screen when it opens again, continue from the exercise that was in view.
  const seen = useLiveQuery(async () => (await getKv<Focus>('focus')) ?? null); const back = useRef(false);
  useEffect(() => { if (seen === undefined || !sets || back.current) return; back.current = true; if (seen?.session === session.id && session.items.some((i) => i.id === seen.item && !i.skipped && workDone(i) < i.sets)) setCur(seen.item); });
  useEffect(() => { if (cur && back.current) void setKv('focus', { session: session.id, item: cur, at: Date.now() } satisfies Focus); }, [cur, session.id]);
  const nextOpen = item && [...session.items.slice(session.items.indexOf(item) + 1), ...session.items].find((i) => i.id !== item.id && !i.skipped && workDone(i) < i.sets);
  const finish = async () => { const r = await finishWorkout(session.id); if (r === 'discarded') { nav('/', { replace: true }); return; } onDone(session.id); void refreshInsights(); };
  if (!sets || !profile) return null; const left = session.items.filter((i) => !i.skipped && workDone(i) < i.sets).length;
  return <main className="wo"><div className="wo-top">
    <div className="row between"><button className="icon-btn" aria-label={t('מזעור, האימון ממשיך', 'Minimise, workout keeps running')} onClick={() => nav('/')}><ChevronDown size={24} /></button><div className="center grow"><div className="b trunc">{localName(session.name, getLang())}</div><div className="cap"><Num>{clock(elapsed)}</Num></div></div><button className="icon-btn acc" aria-label={t('לשאול את המאמן בלי לצאת מהאימון', 'Ask the coach without leaving the workout')} onClick={() => setSheet('coach')}><MessageCircle size={23} /></button><button className="btn small" onClick={() => (left ? setSheet('finish') : void finish())}>{t('סיום', 'Finish')}</button></div>
    {session.items.length > 0 && <nav className="strand" aria-label={t('תרגילי האימון', 'Workout exercises')} style={{ overflowX: 'auto', scrollbarWidth: 'none' }}><StringLine beat={sets.length} />{session.items.map((i, n) => { const d = workDone(i); const s = i.skipped ? 'skip' : d >= i.sets ? 'done' : d ? 'part' : ''; const e = ex(i.exerciseId); return <button key={i.id} aria-current={i.id === item?.id ? 'step' : undefined} aria-label={`${n + 1}. ${e ? tl(e.name) : ''}, ${d}/${i.sets}${i.skipped ? `, ${t('דולג', 'skipped')}` : ''}`} onClick={() => setCur(i.id)}><span className={`bead ${s}${i.id === item?.id ? ' now' : ''}`} /></button>; })}</nav>}
  </div>
    {item ? <ItemView key={item.id} session={session} item={item} sets={sets.filter((s) => s.itemId === item.id).sort((a, b) => a.order - b.order)} doneCount={workDone(item)} place={[session.items.indexOf(item) + 1, session.items.length]} sheet={sheet} openSheet={setSheet} next={nextOpen ?? null} goNext={() => (nextOpen ? setCur(nextOpen.id) : void finish())} autoRest={prefs.restAutoStart} />
      : <div className="wo-main"><div className="empty"><p>{t('אימון ריק. מוסיפים את התרגיל הראשון.', 'Empty workout. Add the first exercise.')}</p><button className="btn primary" onClick={() => setSheet('add')}><Plus size={18} />{t('הוספת תרגיל', 'Add exercise')}</button></div></div>}
    {item && <Sheet open={sheet === 'menu'} onClose={() => setSheet(null)} title={ex(item.exerciseId) ? tl(ex(item.exerciseId)!.name) : t('תרגיל שנמחק', 'Deleted exercise')}><div className="list">
      <button onClick={() => setSheet('swap')}><span className="grow">{t('להחליף תרגיל', 'Swap exercise')}</span></button>
      <button onClick={() => setSheet('note')}><span className="grow">{t('הערות', 'Notes')}</span></button>
      {(ex(item.exerciseId)?.equipment ?? []).some((x) => x === 'barbell' || x === 'plate_loaded') && <button onClick={() => setSheet('plates')}><span className="grow">{t('חישוב פלטות', 'Plate calculator')}</span></button>}
      <button onClick={() => setSheet('machine')}><span className="grow">{t('מכונה או וריאציה', 'Machine or variation')}</span></button>
      <button onClick={async () => { setSheet(null); await updateItem(session.id, item.id, { skipped: !item.skipped }); if (!item.skipped && nextOpen) setCur(nextOpen.id); toast(item.skipped ? t('חזר לאימון', 'Back in the workout') : t('דולג', 'Skipped'), () => updateItem(session.id, item.id, { skipped: item.skipped })); }}><span className="grow">{item.skipped ? t('לבטל דילוג', 'Undo skip') : t('לדלג היום', 'Skip today')}</span></button>
      <button onClick={() => setSheet('order')}><span className="grow">{t('סדר התרגילים', 'Reorder exercises')}</span></button>
      <button onClick={() => setSheet('add')}><span className="grow">{t('להוסיף תרגיל', 'Add an exercise')}</span></button>
      <button onClick={() => { setSheet(null); nav(`/exercise/${item.exerciseId}`); }}><span className="grow">{t('הוראות והיסטוריה', 'Instructions and history')}</span></button>
      <button className="bad" onClick={() => setSheet('discard')}><span className="grow">{t('למחוק את האימון', 'Discard workout')}</span></button></div>
      <div className="stack-s"><h3>{t('סטים מתוכננים', 'Planned sets')}</h3><Stepper small label={t('סטים', 'Sets')} value={item.sets} step={1} min={1} max={10} onChange={(v) => v && void updateItem(session.id, item.id, { sets: v })} /><div className="row"><Field label={t('חזרות, מינימום', 'Reps, min')}><NumInput value={item.repMin} min={1} max={100} onChange={(v) => v && void updateItem(session.id, item.id, { repMin: v, repMax: Math.max(v, item.repMax) })} /></Field><Field label={t('מקסימום', 'Max')}><NumInput value={item.repMax} min={1} max={100} onChange={(v) => v && void updateItem(session.id, item.id, { repMax: v, repMin: Math.min(v, item.repMin) })} /></Field></div><p className="cap">{t('משפיע על האימון הזה בלבד. את התוכנית עורכים במסך האימונים.', 'This workout only. Edit the program in Training.')}</p></div></Sheet>}
    <Sheet open={sheet === 'order'} onClose={() => setSheet(null)} title={t('סדר התרגילים', 'Reorder exercises')}><div className="list">{session.items.map((i, n) => <div key={i.id}><span className="grow">{ex(i.exerciseId) ? tl(ex(i.exerciseId)!.name) : '?'}</span>{([-1, 1] as const).map((d) => <button key={d} className="icon-btn" disabled={n + d < 0 || n + d >= session.items.length} style={{ opacity: n + d < 0 || n + d >= session.items.length ? 0.25 : 1 }} aria-label={d < 0 ? t('למעלה', 'Up') : t('למטה', 'Down')} onClick={() => void editItems(session.id, (l) => { const a = [...l]; const [x] = a.splice(n, 1); a.splice(n + d, 0, x!); return a; })}>{d < 0 ? <ArrowUp size={18} /> : <ArrowDown size={18} />}</button>)}</div>)}</div>
      <p className="cap">{t('הסדר משתנה באימון הזה בלבד.', 'The order changes for this workout only.')}</p>{session.programId && session.dayId && <button className="btn block" onClick={async () => { setSheet(null); const undo = await orderInProgram(session.id); toast(undo ? t('הסדר נשמר גם בתוכנית', 'Order saved to the program too') : t('הסדר בתוכנית כבר כזה', 'The program already has this order'), undo ?? undefined); }}>{t('לשמור את הסדר גם בתוכנית', 'Save this order to the program too')}</button>}</Sheet>
    <ExercisePicker open={sheet === 'add'} onClose={() => setSheet(null)} onPick={async (e) => { setSheet(null); setCur(await addExercise(session.id, e, profile)); }} />
    {item && <ExercisePicker open={sheet === 'swap'} insteadOf={item.exerciseId} onClose={() => setSheet(null)} onPick={async (e) => { setSheet(null); setCur(null); await swapExercise(session.id, item.id, e, profile); const s = await get('session', session.id); setCur(s?.items.find((i) => i.exerciseId === e.id && i.replacedFrom === item.exerciseId)?.id ?? null); if (session.programId) toast(t('הוחלף להיום. להחליף גם בתוכנית?', 'Swapped for today. Change the program too?'), async () => { const undo = await swapInProgram(session, item.exerciseId, e, profile); if (undo) setTimeout(() => toast(t('הוחלף גם בתוכנית', 'Changed in the program too'), undo), 50); }, t('כן', 'Yes')); }} />}
    {item && <MachineSheet open={sheet === 'machine'} onClose={() => setSheet(null)} exerciseId={item.exerciseId} value={item.machineId} onPick={async (m) => { setSheet(null); if (sets.some((s) => s.itemId === item.id)) toast(t('סטים שכבר נרשמו נשארים במכונה הקודמת', 'Sets already logged stay with the previous machine')); await updateItem(session.id, item.id, { machineId: m }); if (session.programId) toastProgram(session, item, m); }} />}
    <Confirm open={sheet === 'finish'} onClose={() => setSheet(null)} title={t('לסיים את האימון?', 'Finish workout?')} body={t(`${left} תרגילים עוד לא הושלמו. מה שנרשם נשמר, והתוכנית ממשיכה לאימון הבא.`, `${left} exercises aren’t complete. Everything logged is saved and the program moves on.`)} action={t('לסיים ולשמור', 'Finish and save')} onConfirm={() => void finish()} />
    <Confirm open={sheet === 'discard'} onClose={() => setSheet(null)} danger title={t('למחוק את האימון?', 'Discard workout?')} body={t(`${sets.length} סטים יימחקו.`, `${sets.length} sets will be deleted.`)} action={t('למחוק', 'Discard')} onConfirm={async () => { const undo = await deleteWorkout(session.id); nav('/', { replace: true }); toast(t('האימון נמחק', 'Workout discarded'), undo); }} />
    {sheet === 'coach' && <Suspense><CoachSheet onClose={() => setSheet(null)} rest={<RestBar />} /></Suspense>}
    <Toaster top /></main>;
}
/** Offer – never assume – that the program should remember this machine. */
function toastProgram(session: Active, item: SessionItem, machineId: string | null) {
  setTimeout(() => toast(t('לזכור את המכונה בתוכנית?', 'Remember this machine in the program?'), async () => { const p = await get('program', session.programId!); if (p) await patch('program', p.id, { days: p.days.map((d) => (d.id === session.dayId ? { ...d, items: d.items.map((i) => (i.exerciseId === item.exerciseId ? { ...i, machineId } : i)) } : d)) }); }, t('כן', 'Yes')), 400);
}

/** The warm-up for a load. No load gives steps by feel. */
const rampFor = (b: Brief, kg: number | null) => (b.warmupInput ? planWarmup({ ...b.warmupInput, workWeight: kg || null }) : []);

function ItemView({ session, item, sets, doneCount, place, sheet, openSheet, next, goNext, autoRest }: { session: Active; item: SessionItem; sets: Row[]; doneCount: number; place: [number, number]; sheet: SheetName; openSheet: (s: SheetName) => void; next: SessionItem | null; goNext: () => void; autoRest: boolean }) {
  // Messages sit just above the dock, by the thumb, and never over “finish” or the coach button. The dock's height changes with the stage.
  const dock = useCallback((e: HTMLDivElement | null) => { if (!e) return; const o = new ResizeObserver(() => document.documentElement.style.setProperty('--dock', `${e.offsetHeight}px`)); o.observe(e); return () => o.disconnect(); }, []);
  const { ex, profile } = useApp(); const e = ex(item.exerciseId);
  const [extraWarm, setExtraWarm] = useState(false); const [warmKg, setWarmKg] = useState<number | null>(null); const [warmReps, setWarmReps] = useState<number | null>(4); const [changing, setChanging] = useState(false);
  const fresh = useLiveQuery(async () => (e && profile ? brief(session, item, e, profile, ex) : null), [session, item, e, profile, sets.length]) as Brief | null | undefined;
  // Right after a swap the previous exercise's numbers are still here for a moment; they must not be shown or logged for the new one.
  const b = fresh?.exerciseId === item.exerciseId && fresh.machineId === item.machineId ? fresh : null;
  const [weight, setWeight] = useState<number | null>(null); const [reps, setReps] = useState<number | null>(null); const [side, setSide] = useState<SetLog['side']>('both'); const [extra, setExtra] = useState<Extra>(NONE); const [more, setMore] = useState(false); const [why, setWhy] = useState(false); const [edit, setEdit] = useState<Row | null>(null); const [ask, setAsk] = useState(false); const [cool, setCool] = useState(false); const [how, setHow] = useState(false);
  // A second tap within the same moment is a slip, not another set.
  useEffect(() => { if (!cool) return; const id = setTimeout(() => setCool(false), 700); return () => clearTimeout(id); }, [cool]);
  const touched = useRef(false); const busy = useRef(false); const primed = useRef('');
  const work = sets.filter((s) => s.kind === 'work'), warm = sets.filter((s) => s.kind === 'warmup'); const lastWork = work.at(-1); const timed = isTimed(item.exerciseId);
  const prevRows = b?.lastRaw ?? []; const prevFor = (i: number) => prevRows[i] ?? null;
  // Prefill = suggestion only. Nothing is recorded until the button is pressed.
  useEffect(() => {
    if (!b) return; const who = `${item.exerciseId}|${item.machineId ?? ''}|`; const key = `${who}${work.length}`; const same = primed.current.startsWith(who); if (primed.current === key || (touched.current && same)) return;
    if (primed.current && !same) { setChanging(false); setSide('both'); setExtra(NONE); } primed.current = key; touched.current = false;
    const w0 = lastWork?.exerciseId === item.exerciseId && lastWork.machineId === item.machineId ? lastWork.weight : b.plan && b.load !== 'bodyweight' ? b.plan.kg : (b.plan?.kg ?? b.advice.weight ?? (b.load === 'bodyweight' ? 0 : null)); setWeight(w0); const p = prevFor(work.length); const suggested = p && b.advice.action === 'hold' ? p.reps : (b.advice.target ?? item.repMin); setReps(loadThreshold(item) === item.repMax ? Math.min(suggested, item.repMax) : suggested);
  });
  // A load asked for in the coach fills the field for the next set.
  const asked = useLiveQuery(async () => (await getKv<NextLoad>('nextLoad')) ?? null, []); const took = useRef(0);
  useEffect(() => { if (!b || !asked || asked.item !== item.id || took.current === asked.at) return; took.current = asked.at; touched.current = true; setWeight(asked.kg); if (b.plan && !work.length && b.plan.kg !== asked.kg) void savePlan({ ...b.plan, kg: asked.kg, steps: rampFor(b, asked.kg) }, true); }, [b, asked, item.id, work.length]);
  // The chooser closes when the new plan is here, so the old steps never flash by.
  useEffect(() => setChanging(false), [b?.plan?.at]);
  // On a small phone, or with large text, the row in hand comes out from behind the panel whenever the step changes.
  useEffect(() => { if (!b) return; const id = setTimeout(() => { const row = document.querySelector('.set.now'), dock = document.querySelector('.dock'); if (!row || !dock) return; scrollTo({ top: Math.max(0, scrollY + row.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 4) }); }, 150); return () => clearTimeout(id); }, [!b, b?.plan?.at, sets.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!e) return <div className="wo-main"><p className="empty">{t('התרגיל כבר לא קיים בספרייה. אפשר להחליף אותו או לדלג עליו.', 'This exercise no longer exists. Swap it or skip it.')}</p><button className="btn block" onClick={() => openSheet('menu')}>{t('אפשרויות לתרגיל', 'Exercise options')}</button></div>; if (!b) return <div className="wo-main" />;
  const pr = records(b.history); const twoSided = side !== 'both'; const doneAll = doneCount >= item.sets;
  const log = async (kind: 'work' | 'warmup', v?: { weight: number | null; reps: number; rest: number }) => {
    if (busy.current || cool) return; const r = v?.reps ?? reps; if (r === null) { toast(t('כמה חזרות?', 'How many reps?')); return; } busy.current = true; setCool(true);
    try {
      const halfPair = kind === 'work' && twoSided && !(lastWork && lastWork.side !== 'both' && lastWork.side !== side && work.filter((s) => s.side === side).length < work.filter((s) => s.side === lastWork.side).length);
      const s = await logSet(session, item, { load: b.load }, { kind, weight: v ? v.weight : weight, reps: r, ...(kind === 'work' ? { ...extra, side, certainty: weight === null ? 'unverified' as const : 'exact' as const } : {}) }, { autoRest: autoRest && !halfPair && !(kind === 'work' && !next && doneCount + 1 >= item.sets) ? (v?.rest ?? b.rest) : null });
      if (kind === 'work') { setExtra(NONE); if (twoSided) setSide(side === 'left' ? 'right' : 'left'); touched.current = false; if (pr.bestE1rm && s.weight && s.reps <= 12 && s.weight * (1 + (s.reps === 1 ? 0 : s.reps) / 30) > pr.bestE1rm.value + 0.01 && !twoSided) toast(t('שיא חדש בתרגיל הזה', 'New best on this exercise')); }
    } catch (err) { toast(t('הסט לא נשמר. נסו שוב.', 'Set wasn’t saved. Try again.')); console.error(err); } finally { busy.current = false; }
  };
  /** A missing load is a choice the person makes once per exercise, never a slip. */
  const logWork = () => { if (weight === null && b.load !== 'bodyweight' && !(lastWork && lastWork.weight === null)) { setAsk(true); return; } void log('work'); };
  /** Keeps the load, the warm-up steps made for it, and a skip, so leaving the screen changes nothing. */
  const choose = (kg: number | null, skip: boolean) => { setCool(true); return savePlan({ session: session.id, item: item.id, exercise: item.exerciseId, machine: item.machineId, kg: kg || null, steps: rampFor(b, kg), skip }); };
  const skipWarm = async () => { const undo = await choose(b.plan && !changing ? b.plan.kg : weight, true); toast(t('בלי חימום בתרגיל הזה', 'No warm-up on this exercise'), undo); };
  /** Taking back the latest work set puts its numbers back in the fields: it is mostly undone to be corrected. */
  const del = async (s: Row) => { const old = await deleteSet(s.id); setEdit(null); if (old && s.id === lastWork?.id) { touched.current = true; primed.current = primed.current.replace(/\d+$/, ''); setWeight(old.weight); setReps(old.reps); if (old.side !== 'both') setSide(old.side); } if (old) toast(t('הסט נמחק', 'Set deleted'), () => restoreSet(old)); };
  const extraOn = JSON.stringify(extra) !== JSON.stringify(NONE); const unit = timed ? t('שנ׳', 'sec') : t('חזרות', 'reps');
  const rows: ReactNode[] = []; const slots = Math.max(item.sets * (twoSided || work.some((s) => s.side !== 'both') ? 2 : 1), work.length);
  const copy = (p: Row) => { touched.current = true; if (p.weight !== null) setWeight(p.weight); setReps(p.reps); };
  for (let i = 0; i < slots; i++) { const s = work[i], p = prevFor(i); rows.push(s
    ? <div key={s.id} className={`set done${Date.now() - s.at < 1500 ? ' fresh' : ''}`}><button className="set-main" onClick={() => setEdit(s)} aria-label={`${t('סט', 'Set')} ${i + 1}: ${setText(s)}, ${t('עריכה', 'edit')}`}><span className="idx num">{i + 1}</span><span className="big"><Num>{setText(s)}</Num>{s.side !== 'both' && <span className="cap"> {sideName(s.side)}</span>}{s.certainty !== 'exact' && <span className="cap"> {t('לא מאומת', 'unverified')}</span>}</span><span className="prev">{p && <Num>{setText(p)}</Num>}</span></button>{s === lastWork ? <button className="icon-btn" aria-label={t(`לבטל את סט ${i + 1}`, `Undo set ${i + 1}`)} onClick={() => void del(s)}><Undo2 size={19} /></button> : <Check size={20} className="acc" style={{ justifySelf: 'center' }} aria-hidden />}</div>
    : <div key={i} className={`set todo${i === work.length ? ' now' : ''}`}><div className="set-main"><span className="idx num">{i + 1}</span><span className="sub"><Num>{item.repMin === item.repMax ? item.repMin : `${item.repMin}–${item.repMax}`}</Num> {unit}</span><span className="prev">{p && <Num>{setText(p)}</Num>}</span></div>{p ? <button className="icon-btn acc" aria-label={t(`להעתיק ${setText(p)} מהפעם הקודמת`, `Copy ${setText(p)} from last time`)} onClick={() => copy(p)}><Copy size={18} /></button> : <span />}</div>); }
  const extraPrev = prevRows.slice(slots);
  // Three stages, one at a time: choose the load, warm up, log work sets. Nothing to warm up for means straight to work.
  const warms = !timed && !!b.warmupInput && rampFor(b, null).length > 0; const prep = warms && !work.length && !b.skipWarm; const choosing = prep && b.load !== 'bodyweight' && (!b.plan || changing);
  const ramp = choosing ? rampFor(b, weight) : b.warmup; const step = prep && !choosing ? ramp[warm.length] : undefined; const target = <span style={{ whiteSpace: 'nowrap' }}><Num>{item.sets} × {item.repMin === item.repMax ? item.repMin : `${item.repMin}–${item.repMax}`}</Num> {unit}</span>;
  const phase = choosing ? t('בחירת משקל עבודה', 'Choose working weight') : step ? t(`חימום ${warm.length + 1} מתוך ${ramp.length}`, `Warm-up ${warm.length + 1} of ${ramp.length}`) : null;
  const feel = (s: WarmupSet) => (b.load === 'bodyweight' ? t('בקלות', 'easy') : s.pct < 0.45 ? t('משקל קל', 'light load') : s.pct < 0.75 ? t('משקל בינוני', 'moderate load') : t('קצת פחות ממשקל העבודה', 'just below the work load'));
  const warmText = (s: Row) => (s.weight === null ? `${s.reps} ${t('חזרות', 'reps')}` : setText(s));
  const warmDone = warm.map((s, i) => <div key={s.id} className={`set done${Date.now() - s.at < 1500 ? ' fresh' : ''}`}><button className="set-main" onClick={() => setEdit(s)} aria-label={`${t('חימום', 'Warm-up')} ${i + 1}: ${warmText(s)}, ${t('עריכה', 'edit')}`}><span className="idx"><Check size={15} /></span><span className="b"><bdi>{warmText(s)}</bdi></span><span className="sub">{s.weight !== null && b.plan?.kg ? <Num>{Math.round((100 * s.weight) / b.plan.kg)}%</Num> : null}</span></button>{i === warm.length - 1 ? <button className="icon-btn" aria-label={t(`לבטל את חימום ${i + 1}`, `Undo warm-up ${i + 1}`)} onClick={() => void del(s)}><Undo2 size={19} /></button> : <span />}</div>);

  return <><div className="wo-main enter">
    <div className="row between" style={{ alignItems: 'flex-start' }}><div className="grow"><p className="wo-pos">{t(`תרגיל ${place[0]} מתוך ${place[1]}`, `Exercise ${place[0]} of ${place[1]}`)}<span> · {item.skipped ? t('דולג', 'skipped') : phase ?? (doneAll ? t('כל הסטים נרשמו', 'all sets logged') : t(`סט ${doneCount + 1} מתוך ${item.sets}`, `set ${doneCount + 1} of ${item.sets}`) )}</span></p><h1>{tl(e.name)}</h1></div><button className="icon-btn tint" aria-label={t('אפשרויות לתרגיל', 'Exercise options')} onClick={() => openSheet('menu')}><Ellipsis size={22} /></button></div>
    <div className="chips wo-chips"><button className="chip" onClick={() => openSheet('machine')}><span className="trunc">{b.machine ? b.machine.name : t('מכונה', 'Machine')}</span></button><button className="chip" onClick={() => openSheet('swap')}>{t('תפוס? להחליף', 'Taken? Swap')}</button><button className="chip" onClick={() => setHow(true)}>{t('איך עושים', 'How to')}</button></div><Sheet open={how} onClose={() => setHow(false)} title={tl(e.name)}>{how && <HowTo e={e} />}</Sheet>
    {!step && b.advice.weight !== null && (!work.length || weight === b.advice.weight) && <button className="advice" onClick={() => setWhy(true)}><span className="grow"><b>{b.advice.action === 'increase' && b.load === 'bodyweight' && b.advice.weight === 0 ? t('להוסיף משקל או קושי', 'Add load or difficulty') : b.advice.verify ? <>{t('לאמת', 'Verify')} <bdi>{w(b.advice.weight)}</bdi></> : <>{b.advice.action === 'increase' ? t('להעלות ל-', 'Go up to ') : b.advice.action === 'decrease' ? t('לרדת ל-', 'Drop to ') : t('להישאר ב-', 'Stay at ')}<bdi>{b.load === 'bodyweight' && b.advice.weight === 0 ? t('משקל גוף', 'bodyweight') : w(b.advice.weight)}</bdi></>}</b>{b.load === 'perSide' && <span className="cap"> {t('לכל צד', 'per side')}</span>}<span className="sub why">{iso(tl(b.advice.reason))}</span></span><span className="link">{t('למה?', 'Why?')}</span></button>}
    {item.note && <p className="note">{item.note}</p>}{b.notes.slice(0, 1).map((n) => <button key={n.id} className="note" onClick={() => openSheet('note')}>{n.text} <span className="cap">{fmtDate(n.at)}</span></button>)}
    {choosing && <section className="card stack-s" aria-label={phase!}>
      {b.advice.weight === null && <p>{iso(tl(b.advice.reason))}</p>}
      <p><span className="b">{target}</span>{b.last && <span className="sub"> · {t('קודם', 'Last')}: {inRow(prevRows.map(setText))}</span>}</p>
      {weight ? ramp.length > 0 && <p className="sub">{t('חימום', 'Warm-up')}: {inRow(ramp.map((s) => `${wNum(s.weight)} × ${s.reps}`))}</p> : <p className="sub">{t('החימום מחושב לפי המשקל שבוחרים. בלי הערכה מתחילים קל.', 'Warm-ups are worked out from this load. No idea yet? Start light.')}</p>}
      {warm.length > 0 && <div className="sets">{warmDone}</div>}</section>}
    {step && <section className="card warm" aria-label={t('חימום', 'Warm-up')}>
      {b.load !== 'bodyweight' && <div className="row between warm-head"><span>{b.plan?.kg ? <>{t('לקראת', 'Towards')} <bdi className="b">{w(b.plan.kg)}</bdi></> : t('לקראת משקל עבודה', 'Towards your work load')} · {target}</span><button className="link" onClick={() => { setWeight(b.plan?.kg ?? null); setChanging(true); }}>{t('שינוי משקל', 'Change load')}</button></div>}
      <div className="sets"><div className="set-head cap"><span>{t('סט', 'Set')}</span><span>{t('חימום', 'Warm-up')}</span><span>{b.plan?.kg ? t('מהמשקל', 'Of load') : ''}</span><span className="center">{t('מנוחה', 'Rest')}</span></div>{warmDone}{ramp.slice(warm.length).map((s, i) => <div key={i} className={`set todo${i ? '' : ' now'}`}><div className="set-main"><span className="idx num">{warm.length + i + 1}</span><span className="b">{s.weight === null ? <><Num>{s.reps}</Num> {t('חזרות', 'reps')}</> : <Num>{wNum(s.weight)} × {s.reps}</Num>}</span><span className="sub">{s.weight === null ? feel(s) : b.plan?.kg ? <Num>{Math.round((100 * s.weight) / b.plan.kg)}%</Num> : null}</span></div><span className="sub center"><Num>{clock(s.restSec)}</Num></span></div>)}</div></section>}
    {!phase && <><section className="card" style={{ paddingBlock: 6 }} aria-label={t('סטי עבודה', 'Work sets')}><div className="sets"><div className="set-head cap"><span>{t('סט', 'Set')}</span><span>{t('היום', 'Today')}</span><span>{b.last ? <>{t('קודם', 'Last')} · <Num>{fmtDate(b.last.date, { day: 'numeric', month: 'numeric' })}</Num></> : t('אין רישום קודם', 'No previous log')}</span><span /></div>{rows}</div></section>
    {(extraPrev.length > 0 || pr.heaviest) && <p className="cap" style={{ paddingInline: 4 }}>{extraPrev.length > 0 && <>{t('עוד בפעם הקודמת:', 'Also last time:')} {inRow(extraPrev.map(setText))}{pr.heaviest && ' · '}</>}{pr.heaviest && <>{t('שיא', 'Best')} <Num>{wNum(pr.heaviest.weight)} × {pr.heaviest.reps}</Num></>}</p>}
    {(warm.length > 0 || (warms && !work.length)) && <details className="warm-log"><summary><span className="grow">{t('חימום', 'Warm-up')} · {warm.length ? <Num>{warm.length}</Num> : b.skipWarm ? t('דולג', 'skipped') : t('לא נחוץ', 'not needed')}</span><ChevronDown size={18} aria-hidden /></summary><div className="sets">{warmDone}</div>{!work.length && b.plan?.skip && <button className="link" onClick={() => void savePlan({ ...b.plan!, skip: false })}><Undo2 size={17} />{t('לחזור לחימום', 'Back to the warm-up')}</button>}{!work.length && <button className="link" onClick={() => { setWarmKg(warm.at(-1)?.weight ?? null); setWarmReps(4); setExtraWarm(true); }}><Plus size={17} />{t('להוסיף סט חימום', 'Add warm-up set')}</button>}</details>}</>}
  </div>
    <div className="dock" ref={dock}><RestBar />
      {choosing ? <><div><div className="dock-label"><span>{t('משקל עבודה', 'Working weight')} ({unitName()})</span>{b.load === 'perSide' && <span>{t('לכל צד', 'per side')}</span>}</div><WeightStepper label={t('משקל עבודה', 'Working weight')} kg={weight} step={b.increment} onChange={(v) => { touched.current = true; setWeight(v); }} /></div>
        <button className="btn primary block" disabled={cool} onClick={() => void choose(weight, false)}>{!weight ? t('אין לי הערכה · להתחיל קל', 'Not sure · start light') : ramp.length ? t('לחימום', 'Start warm-up') : t('לסטי העבודה', 'To work sets')}</button>
        {(!weight || ramp.length > 0) && <button className="link dock-skip" disabled={cool} onClick={() => void skipWarm()}>{t('לדלג על החימום', 'Skip the warm-up')}</button>}
      </> : step ? <><p className="dock-step" aria-live="polite">{step.weight !== null && <><bdi>{w(step.weight)}</bdi> · </>}<Num>{step.reps}</Num> {t('חזרות', 'reps')}{step.weight === null && ` · ${feel(step)}`}{b.load === 'perSide' && <span className="cap"> {t('לכל צד', 'per side')}</span>}</p>
        <button className="btn primary block" disabled={cool} onClick={() => void log('warmup', { weight: step.weight, reps: step.reps, rest: step.restSec })}>{t(`סיימתי חימום ${warm.length + 1}`, `Log warm-up ${warm.length + 1}`)}</button>
        <button className="link dock-skip" disabled={cool} onClick={() => void skipWarm()}>{t('לדלג על החימום', 'Skip the warm-up')}</button>
      </> : <>
      <div className="dock-fields"><div><div className="dock-label"><span>{b.load === 'bodyweight' ? t('תוספת', 'Added') : t('משקל', 'Weight')} ({unitName()})</span>{b.load === 'perSide' && <span>{t('לכל צד', 'per side')}</span>}</div><WeightStepper label={t('משקל', 'Weight')} kg={weight} step={b.increment} onChange={(v) => { touched.current = true; setWeight(v); }} /></div>
        <div><div className="dock-label"><span>{timed ? t('שניות', 'Seconds') : t('חזרות', 'Reps')}</span></div><Stepper label={timed ? t('שניות', 'Seconds') : t('חזרות', 'Reps')} value={reps} step={timed ? 5 : 1} max={500} onChange={(v) => { touched.current = true; setReps(v); }} /></div></div>
      {e.unilateral && <Seg label={t('צד', 'Side')} value={side} onChange={setSide} options={[['both', t('שני הצדדים זהים', 'Both sides equal')], ['right', t('ימין', 'Right')], ['left', t('שמאל', 'Left')]]} />}
      <div className="row"><button className="icon-btn tint" style={{ width: 58, height: 58, color: extraOn ? 'var(--accent)' : undefined }} aria-label={t('פרטי הסט: כשל, חלקיות, טכניקה, כאב', 'Set details: failure, partials, technique, pain')} onClick={() => setMore(true)}><SlidersHorizontal size={21} /></button>
        {doneAll ? <><button className="btn" style={{ minHeight: 58, paddingInline: 14 }} disabled={cool} onClick={logWork}>{t('עוד סט', 'Extra set')}</button><button className="btn primary next" onClick={goNext}>{next ? <><span className="cap">{t('התרגיל הבא', 'Next exercise')}</span><span>{ex(next.exerciseId) ? tl(ex(next.exerciseId)!.name) : t('תרגיל שנמחק', 'Deleted exercise')}</span></> : t('לסיים אימון', 'Finish workout')}</button></> : <button className="btn primary grow" disabled={cool} onClick={logWork}>{t(`לרשום סט ${doneCount + 1}`, `Log set ${doneCount + 1}`)}</button>}</div></>}
    </div>
    <Sheet open={extraWarm} onClose={() => setExtraWarm(false)} title={t('סט חימום נוסף', 'Extra warm-up set')}>
      <div className="stack">
        {b.load !== 'bodyweight' && <Field label={t('משקל', 'Weight')}><WeightStepper label={t('משקל חימום', 'Warm-up weight')} kg={warmKg} step={b.increment} onChange={setWarmKg} /></Field>}
        <Field label={t('חזרות', 'Reps')}><Stepper label={t('חזרות חימום', 'Warm-up reps')} value={warmReps} min={1} max={30} step={1} onChange={setWarmReps} /></Field>
        <button className="btn primary" disabled={!warmReps || (b.load !== 'bodyweight' && (!warmKg || (weight != null && warmKg >= weight)))} onClick={() => { if (warmReps) { setExtraWarm(false); void log('warmup', { weight: b.load === 'bodyweight' ? null : warmKg, reps: warmReps, rest: 120 }); } }}>{t('לרשום חימום', 'Log warm-up')}</button>
      </div>
    </Sheet>
    <Sheet open={why} onClose={() => setWhy(false)} title={t('למה המשקל הזה', 'Why this load')}><p>{iso(tl(b.advice.reason))}</p>{b.advice.notes.map((n) => <p key={n.en} className="note">{tl(n)}</p>)}<p className="sub">{t(`להעלאה נדרשות לפחות ${loadThreshold(item)} חזרות מלאות בכל סט מתוכנן באותו משקל ובטכניקה תקינה. במדרגה גדולה בדקו אם יש תוספת קטנה יותר.`, `Reach at least ${loadThreshold(item)} clean reps in every planned set at the same load. Check for smaller increments if the jump is large.`)}</p><p className="sub">{t(`מנוחה מומלצת: ${clock(b.rest)}. אפשר להתחיל מאוחר יותר אם עוד לא התאוששת.`, `Suggested rest: ${clock(b.rest)}. Take longer if you haven’t recovered.`)}</p>{!profile?.exerciseGoals[item.exerciseId] && <Link className="link" to={`/exercise/${item.exerciseId}`}>{t('לתרגיל הזה אין מטרה משלו. להגדיר כוח, שריר או סיבולת', 'This exercise has no goal of its own. Set strength, muscle or endurance')} <Forward /></Link>}</Sheet>
    <Sheet open={ask} onClose={() => setAsk(false)} title={t('כמה משקל היה?', 'What was the load?')}><WeightStepper label={t('משקל הסט', 'Set load')} kg={weight} step={b.increment} onChange={(v) => { touched.current = true; setWeight(v); }} />{b.load === 'perSide' && <p className="cap">{t('המשקל בכל צד או בכל יד', 'The load on each side or in each hand')}</p>}
      <button className="btn primary block" disabled={weight === null} onClick={() => { setAsk(false); void log('work'); }}>{t('לרשום את הסט', 'Log the set')}</button><button className="btn block" onClick={() => { setAsk(false); void log('work'); }}>{t('לא ידוע, לרשום בלי משקל', 'Unknown, log without a load')}</button><p className="cap">{t('סט בלי משקל נספר, אבל לא נכנס לשיאים ולהמלצות על עומס. אפשר להשלים אחר כך בלחיצה על הסט.', 'A set without a load still counts, but not towards records or load advice. Tap the set later to fill it in.')}</p></Sheet>
    <Sheet open={more} onClose={() => setMore(false)} title={t('פרטי הסט הבא', 'Details for the next set')}><SetExtras v={extra} onChange={setExtra} /><button className="btn primary block" onClick={() => setMore(false)}>{t('אישור', 'Done')}</button></Sheet>
    {edit && <EditSet s={edit} step={b.increment} onClose={() => setEdit(null)} onDelete={() => void del(edit)} />}
    <PlateCalc open={sheet === 'plates'} onClose={() => openSheet(null)} kg={step?.weight ?? weight} perSide={b.load === 'perSide'} onPick={(v) => { if (step && b.plan) void savePlan({ ...b.plan, steps: b.plan.steps.map((s, i) => (i === warm.length ? { ...s, weight: v } : s)) }); else { touched.current = true; setWeight(v); } openSheet(null); }} />
    <NoteSheet open={sheet === 'note'} onClose={() => openSheet(null)} exerciseId={item.exerciseId} machineId={item.machineId} notes={b.notes} />
  </>;
}

export function SetExtras({ v, onChange }: { v: Extra; onChange: (e: Extra) => void }) {
  const s = (p: Partial<Extra>) => onChange({ ...v, ...p }); const same = <T,>(a: T, b: T) => (a === b ? null : b);
  return <div className="stack-l"><div className="list"><label><span className="grow">{t('כשל טכני', 'Technical failure')}</span><input type="checkbox" role="switch" className="switch" checked={v.failure} onChange={(e) => s({ failure: e.target.checked, rir: e.target.checked ? 0 : null })} /></label></div>
    <div className="stack-s"><span className="b">{t('חזרות ברזרבה (RIR)', 'Reps in reserve (RIR)')}</span><Seg label="RIR" value={v.rir} onChange={(x) => s({ rir: same(v.rir, x), failure: x === 0 && v.rir !== 0 })} options={[[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4+']]} /></div>
    <div className="stack-s"><span className="b">{t('חזרות חלקיות', 'Partial reps')}</span><Stepper small label={t('חזרות חלקיות', 'Partial reps')} value={v.partials} step={1} max={100} onChange={(x) => s({ partials: x ?? 0 })} /></div>
    <div className="stack-s"><span className="b">{t('טכניקה', 'Technique')}</span><Seg label={t('טכניקה', 'Technique')} value={v.technique} onChange={(x) => s({ technique: same(v.technique, x) })} options={[['good', t('נקייה', 'Clean')], ['ok', t('סבירה', 'OK')], ['poor', t('נשברה', 'Broke down')]]} /></div>
    <div className="stack-s"><span className="b">{t('טווח תנועה', 'Range of motion')}</span><Seg label={t('טווח תנועה', 'Range of motion')} value={v.rom} onChange={(x) => s({ rom: same(v.rom, x) })} options={[['full', t('מלא', 'Full')], ['reduced', t('חלקי', 'Reduced')]]} /></div>
    <div className="stack-s"><span className="b">{t('כאב או אי-נוחות (0–10)', 'Pain or discomfort (0–10)')}</span><Stepper small label={t('כאב', 'Pain')} value={v.pain} step={1} max={10} onChange={(x) => s({ pain: x })} />{(v.pain ?? 0) > 0 && <input className="input" value={v.painNote} maxLength={300} placeholder={t('איפה ומתי?', 'Where and when?')} aria-label={t('תיאור הכאב', 'Describe the pain')} onChange={(e) => s({ painNote: e.target.value })} />}{(v.pain ?? 0) >= 7 && <p className="note danger">{t('כאב חזק הוא סיבה לעצור את התרגיל. אם הוא חד, מקרין או לא חולף, כדאי להיבדק.', 'Strong pain is a reason to stop this exercise. If it is sharp, radiating or persistent, get it checked.')}</p>}</div>
    <Field label={t('הערה', 'Note')}><input value={v.note} maxLength={500} onChange={(e) => s({ note: e.target.value })} /></Field></div>;
}
export function EditSet({ s, step, onClose, onDelete }: { s: Row; step: number; onClose: () => void; onDelete: () => void }) {
  const [v, setV] = useState(s); const p = (x: Partial<SetLog>) => setV({ ...v, ...x });
  const save = async () => { const { id, ...d } = v; await put('set', id, d); onClose(); toast(t('עודכן', 'Updated'), () => restoreSet(s)); };
  return <Sheet open onClose={onClose} title={s.kind === 'warmup' ? t('סט חימום', 'Warm-up set') : t('עריכת סט', 'Edit set')} action={<button className="link danger" onClick={onDelete}>{t('מחיקה', 'Delete')}</button>}>
    <div className="dock-fields"><div><div className="dock-label">{t('משקל', 'Weight')} ({unitName()})</div><WeightStepper label={t('משקל', 'Weight')} kg={v.weight} step={step} onChange={(x) => p({ weight: x, certainty: x === null ? 'unverified' : v.certainty === 'unverified' ? 'exact' : v.certainty })} /></div><div><div className="dock-label">{t('חזרות', 'Reps')}</div><Stepper label={t('חזרות', 'Reps')} value={v.reps} step={1} max={500} onChange={(x) => p({ reps: x ?? 0, repsMax: null })} /></div></div>
    <button className="btn primary block" onClick={() => void save()}>{t('שמירה', 'Save')}</button>
    <div className="stack-s"><span className="b">{t('סוג', 'Type')}</span><Seg label={t('סוג', 'Type')} value={v.kind} onChange={(k) => p({ kind: k })} options={[['work', t('סט עבודה', 'Work set')], ['warmup', t('חימום', 'Warm-up')]]} /></div>
    <div className="stack-s"><span className="b">{t('המשקל ידוע?', 'Is the load certain?')}</span><Seg label={t('ודאות', 'Certainty')} value={v.certainty} onChange={(c) => p({ certainty: c })} options={[['exact', t('מדויק', 'Exact')], ['estimated', t('משוער', 'Estimated')], ['unverified', t('לא מאומת', 'Unverified')]]} /></div>
    {s.kind === 'work' && <><div className="stack-s"><span className="b">{t('מנוחה לפני הסט (שניות)', 'Rest before set (seconds)')}</span><Stepper small label={t('מנוחה', 'Rest')} value={v.restSec} step={15} max={7200} onChange={(x) => p({ restSec: x, restMeasured: true })} />{v.restSec !== null && !v.restMeasured && <p className="cap">{t('אומדן: תחילת הסט לא סומנה.', 'Estimate: the start of the set wasn’t marked.')}</p>}</div><SetExtras v={v} onChange={(x) => p(x)} /></>}
  </Sheet>;
}
function NoteSheet({ open, onClose, exerciseId, machineId, notes }: { open: boolean; onClose: () => void; exerciseId: string; machineId: string | null; notes: Brief['notes'] }) {
  const [text, setText] = useState('');
  return <Sheet open={open} onClose={onClose} title={t('הערות לתרגיל', 'Exercise notes')}><Field label={t('למשל גובה מושב, אחיזה, תחושה', 'e.g. seat height, grip, feel')}><textarea value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></Field><button className="btn primary block" disabled={!text.trim()} onClick={async () => { await put('exerciseNote', uid(), { exerciseId, machineId, text: text.trim(), at: Date.now() }); setText(''); onClose(); }}>{t('שמירה', 'Save')}</button>
    {notes.length > 0 && <div className="list">{notes.map((n) => <div key={n.id}><span className="grow">{n.text}<span className="cap" style={{ display: 'block' }}>{fmtDate(n.at)}</span></span><button className="icon-btn" aria-label={t('מחיקת הערה', 'Delete note')} onClick={() => { const { id, ...d } = n; void remove('exerciseNote', id); toast(t('נמחק', 'Deleted'), () => put('exerciseNote', id, d)); }}><X size={17} /></button></div>)}</div>}</Sheet>;
}
