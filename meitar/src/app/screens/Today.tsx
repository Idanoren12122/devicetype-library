import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, CloudOff, Moon, Play, Plus, Settings, TriangleAlert } from 'lucide-react';
import type { HomePart, ProgramDay } from '../../shared/model';
import { localName, recoveryConflicts, itemMinutes } from '../../shared/engine/planner';
import { prescribe } from '../../shared/engine/defaults';
import { lastTrained } from '../../shared/engine/analytics';
import { activeTarget, mealTotal, sum } from '../../shared/engine/nutrition';
import { macroMissing } from '../../shared/food/calc';
import { mergeSleep, readiness } from '../../shared/engine/recovery';
import { type SetRow, weekStart } from '../../shared/engine/util';
import { useApp } from '../lib/app';
import { all, byA, byB, range } from '../lib/db';
import { ago, fmtDay, getLang, hm, num, t, tl } from '../lib/i18n';
import { MUSCLE } from '../lib/names';
import { activeProgram, activeSession, startWorkout, upNext } from '../lib/training';
import { useSync, useToday } from '../lib/hooks';
import { Forward, Num, Section, Sheet, toast } from '../ui/kit';
import { RecCard } from './Recommendations';
import { InstallHint } from './Install';
import { Announcement } from './account/Announcement';

export const dayMuscles = (day: ProgramDay, ex: ReturnType<typeof useApp>['ex']) => { const l: Record<string, number> = {}; for (const i of day.items) { const e = ex(i.exerciseId); if (!e || e.pattern === 'mobility') continue; e.primary.forEach((m) => { l[m] = 1; }); e.secondary.forEach((m) => { l[m] = Math.max(l[m] ?? 0, 0.35); }); } return l; };

/** The one big thing on the screen. Long names shrink and wrap instead of being cut. */
const Giant = ({ children, id }: { children: string; id?: string }) => <h1 id={id} className={children.length > 14 ? 'long' : ''}>{children}</h1>;

export default function Today() {
  const { profile, prefs, features, ex, library, account } = useApp(); const nav = useNavigate(); const today = useToday(); const [pick, setPick] = useState(false); const sync = useSync();
  const d = useLiveQuery(async () => {
    const [program, active, weekSessions, sleep, rec, meals, target, recs, allSets, allSessions] = await Promise.all([activeProgram(), activeSession(), range('session', weekStart(today), today), byA('sleep', today), byA('recovery', today), byA('meal', today), all('nutritionTarget'), byB('recommendation', 'open'), all('set'), all('session')]);
    const day = program ? await upNext(program) : null; const last = allSessions.filter((s) => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt)[0];
    return { program, active, day, last, week: weekSessions.filter((s) => s.status === 'done').length, sleep: mergeSleep(sleep), rec: rec[0] ?? null, meals, targets: target, recs, trained: lastTrained(allSets as SetRow[], new Map(allSessions.map((s) => [s.id, s])), ex) };
  }, [today, ex]);
  if (!d || !profile) return null;
  const h = new Date().getHours(); const hello = h < 5 ? t('לילה טוב', 'Good night') : h < 12 ? t('בוקר טוב', 'Good morning') : h < 18 ? t('צהריים טובים', 'Good afternoon') : t('ערב טוב', 'Good evening');
  const go = async (day: ProgramDay) => { await startWorkout({ program: d.program!, day }, profile.gymId); nav('/workout'); };
  const minHours = profile.principles.minHoursBetweenDirect ?? 48; const conflicts = d.day ? recoveryConflicts(d.day, d.trained, library, minHours, Date.now()) : [];
  const muscles = d.day ? dayMuscles(d.day, ex) : {}; const ready = readiness(d.sleep, d.rec, Object.keys(muscles) as never[]); const eaten = sum(d.meals.map(mealTotal)); const target = activeTarget(d.targets, profile, today, today); const T = target?.macros; const partial = d.meals.some((m) => m.items.some((i) => macroMissing(i, 'protein'))) ? '≥' : ''; const track = profile.bodyGoal === 'track';
  // One line per person's choice: energy, or protein for those who hide calories.
  const [ate, of, unit] = prefs.hideCalories ? [eaten.protein, T?.protein, t('ג׳ חלבון', 'g protein')] : [eaten.kcal, T?.kcal, t('קק״ל', 'kcal')];
  const minutes = d.day ? Math.round((d.day.items.reduce((s, i) => { const e = ex(i.exerciseId); if (!e) return s; const p = prescribe(profile, e, e.id); return s + itemMinutes(i, i.restSec ?? (e.compound ? p.restCompound : p.restIsolation), e.compound); }, 5)) / 5) * 5 : 0;
  const trains = prefs.modules.training !== false; const kinds = trains ? null : new Set(['nutrition', 'recovery']);
  const shows = (k: HomePart) => !prefs.homeHide?.includes(k);
  const important = !shows('insight') ? [] : d.recs.filter((r) => r.kind !== 'volume' && (!kinds || kinds.has(r.kind))).sort((a, b) => b.createdAt - a.createdAt).slice(0, 1);
  return <main className="page wide">
    <header><p className="sub"><span className="b" style={{ color: 'var(--ink)' }}>{hello}{profile.name && `, ${profile.name}`}</span><br />{fmtDay(today)}</p><div className="row" style={{ gap: 0 }}>
      {account && (sync.status === 'offline' || sync.status === 'error' || sync.status === 'signed_out') && <Link to="/settings/account" className="icon-btn" aria-label={t(`לא מסונכרן, ${sync.pending} שינויים שמורים במכשיר`, `Not synced, ${sync.pending} changes saved on device`)}><CloudOff size={20} className="warn" /></Link>}
      <Link to="/settings" className="icon-btn" aria-label={t('הגדרות', 'Settings')}><Settings size={22} /></Link></div></header>

    <div className="col">{d.active ? <section className="hero"><div><Giant>{localName(d.active.name, getLang())}</Giant><p className="sub">{t('אימון פתוח', 'Workout in progress')}</p></div><button className="btn primary block" onClick={() => nav('/workout')}><Play size={18} fill="currentColor" />{t('להמשיך', 'Continue')}</button></section>
      : !trains ? (prefs.modules.nutrition ? <section className="hero"><div className="stack-s"><Giant>{d.meals.length ? `${prefs.hideCalories ? partial : ''}${num(ate)}` : t('מה אכלת היום?', 'What did you eat today?')}</Giant><p className="sub">{d.meals.length ? <>{of ? t(`מתוך ${num(of)} ${unit}`, `of ${num(of)} ${unit}`) : unit}</> : of ? t(`היעד היום: ${num(of)} ${unit}`, `Today’s target: ${num(of)} ${unit}`) : t('עוד אין יעד יומי', 'No daily target yet')}</p></div><Link className="btn primary block" to="/nutrition/add"><Plus size={18} aria-hidden />{t('להוסיף אוכל', 'Add food')}</Link></section> : null)
      : d.day && d.program ? <section className="hero" aria-labelledby="next">
        <div className="stack-s"><Giant id="next">{localName(d.day.name, getLang())}</Giant><p className="sub">{t(`${d.day.items.length} תרגילים`, `${d.day.items.length} exercises`)} · {t(`כ-${minutes} דקות`, `about ${minutes} min`)}{d.last && <> · {t('אימון אחרון', 'last workout')} {ago(Math.round((new Date(`${today}T12:00`).getTime() - new Date(`${d.last.date}T12:00`).getTime()) / 864e5))}</>}</p></div>
        {conflicts.length > 0 && <p className="sub row" style={{ alignItems: 'flex-start' }}><TriangleAlert size={16} className="warn" style={{ flex: 'none', marginTop: 3 }} aria-hidden /><span>{t(`${conflicts.map((c) => tl(MUSCLE[c.muscle])).join(', ')}: עבודה ישירה לפני ${Math.min(...conflicts.map((c) => c.hours))} שעות. אפשר להתאמן אם מרגישים מאוששים.`, `${conflicts.map((c) => tl(MUSCLE[c.muscle])).join(', ')}: trained ${Math.min(...conflicts.map((c) => c.hours))}h ago. Fine to train if you feel recovered.`)}</span></p>}
        <button className="btn primary block" onClick={() => void go(d.day!)}><Play size={18} fill="currentColor" />{t('להתחיל אימון', 'Start workout')}</button>
        {shows('plan') && <ol className="run">{d.day.items.map((i) => { const e = ex(i.exerciseId); return <li key={i.id}><span className="grow">{e ? tl(e.name) : t('תרגיל שנמחק', 'Deleted exercise')}</span><span className="sub"><Num>{i.sets} × {i.repMin === i.repMax ? i.repMin : `${i.repMin}–${i.repMax}`}</Num></span></li>; })}</ol>}
        <button className="link" style={{ justifySelf: 'start' }} onClick={() => setPick(true)}>{t('אימון אחר', 'Another workout')}</button>
      </section> : <section className="hero"><Giant>{t('אין תוכנית פעילה', 'No active program')}</Giant><Link className="btn primary" to="/training">{t('לבחור או לבנות תוכנית', 'Choose or build one')}</Link><button className="link" onClick={async () => { await startWorkout({ name: t('אימון חופשי', 'Open workout'), items: [] }); nav('/workout'); }}>{t('אימון בלי תוכנית', 'Train without a program')}</button></section>}</div>

    <div className="col"><Announcement />
    <InstallHint />
    {trains && ready.level === 'low' && <section className="card stack"><div className="row"><Moon size={18} aria-hidden /><h3>{t('ההתאוששות נמוכה מהרגיל', 'Recovery is lower than usual')}</h3></div><p className="sub">{ready.reasons.map(tl).join(' · ')}</p><ul className="stack-s sub">{ready.options.map((o) => <li key={o.en}>• {tl(o)}</li>)}</ul></section>}
    {important.length > 0 && <Section title={t('שווה תשומת לב', 'Worth your attention')} action={d.recs.length > important.length ? <Link className="link" to="/recommendations">{t(`כל ה-${d.recs.length}`, `All ${d.recs.length}`)}</Link> : undefined}>{important.map((r) => <RecCard key={r.id} r={r} />)}</Section>}

    <div className="pair">
      {trains && shows('week') && <Link to="/progress" className="card metric" style={{ color: 'inherit' }}><span className="sub">{t('אימונים השבוע', 'Workouts this week')}</span><span className="num"><bdi dir="ltr">{d.week}<span className="sub"> / {Math.min(6, profile.daysPerWeek)}</span></bdi></span></Link>}
      {prefs.modules.recovery && shows('sleep') && <Link to="/recovery" className="card metric" style={{ color: 'inherit' }}><span className="sub">{d.sleep && !d.sleep.asleepKnown ? t('זמן במיטה', 'Time in bed') : t('שינה', 'Sleep')}</span>{d.sleep ? <span className="num">{hm(d.sleep.minutes)}</span> : <span className="link">{t('לתעד', 'Log')} <Forward /></span>}</Link>}
      {prefs.modules.nutrition && (shows('food') || !trains) && <div className="stack-s" style={{ gridColumn: '1 / -1' }}><Link to={of || track || d.meals.length > 0 ? '/nutrition' : '/nutrition/targets'} className="card stack-s" style={{ color: 'inherit' }}><div className="row between"><span className="sub">{t('תזונה היום', 'Nutrition today')}</span><Forward /></div>
        {!d.meals.length && (of || track) ? <span className="row between"><span className="b">{t('עוד לא נרשם אוכל', 'No food logged yet')}</span>{of ? <span className="sub"><Num>{num(of)}</Num> {unit} {t('ליום', 'a day')}</span> : null}</span> : d.meals.length > 0 ? <><div className="row between"><span className="num" style={{ fontSize: '1.4rem', fontWeight: 660 }}><bdi dir="ltr">{prefs.hideCalories && partial}{num(ate)}{of ? <span className="sub"> / {num(of)}</span> : null}</bdi> <span className="sub">{unit}</span></span>{!prefs.hideCalories && <span className="sub">{t('חלבון', 'Protein')} <Num>{partial}{num(eaten.protein)}{T?.protein ? `/${num(T.protein)}` : ''}</Num></span>}</div>{of ? <div className="bar"><i style={{ width: `${Math.min(100, (ate / of) * 100)}%` }} /></div> : null}</> : <span className="link">{t('כמה לאכול ביום?', 'How much should I eat?')}</span>}</Link>
        {features.ai ? <Link to="/nutrition/scan" className="btn block"><Camera size={18} aria-hidden />{t('לצלם מנה', 'Photograph a meal')}</Link> : trains && <Link to="/nutrition/add" className="btn block"><Plus size={18} aria-hidden />{t('להוסיף אוכל', 'Add food')}</Link>}</div>}
    </div></div>

    <Sheet open={pick} onClose={() => setPick(false)} title={t('איזה אימון?', 'Which workout?')}><div className="list">{d.program?.days.map((x) => <button key={x.id} onClick={() => void go(x)}><span className="grow"><span className="b">{localName(x.name, getLang())}</span><span className="cap trunc" style={{ display: 'block' }}>{x.items.map((i) => { const e = ex(i.exerciseId); return e ? tl(e.name) : ''; }).join(', ')}</span></span><Forward /></button>)}<button onClick={async () => { await startWorkout({ name: t('אימון חופשי', 'Open workout'), items: [] }); toast(t('מוסיפים תרגילים תוך כדי', 'Add exercises as you go')); nav('/workout'); }}><span className="grow b">{t('אימון חופשי', 'Open workout')}</span><Forward /></button></div></Sheet>
  </main>;
}
