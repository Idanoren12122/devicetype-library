import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, Moon, Play, Settings, TriangleAlert } from 'lucide-react';
import type { ProgramDay } from '../../shared/model';
import { localName, recoveryConflicts, itemMinutes } from '../../shared/engine/planner';
import { prescribe } from '../../shared/engine/defaults';
import { lastTrained } from '../../shared/engine/analytics';
import { mealTotal, sum } from '../../shared/engine/nutrition';
import { readiness } from '../../shared/engine/recovery';
import { type SetRow, toDate, weekStart } from '../../shared/engine/util';
import { useApp } from '../lib/app';
import { all, byA, byB, range } from '../lib/db';
import { ago, fmtDay, getLang, hm, num, t, tl } from '../lib/i18n';
import { MUSCLE } from '../lib/names';
import { activeProgram, activeSession, startWorkout, upNext } from '../lib/training';
import { useSync } from '../lib/hooks';
import { Forward, Num, Section, Sheet, toast } from '../ui/kit';
import { BodyMap } from '../ui/charts';
import { RecCard } from './Recommendations';
import { InstallHint } from './Install';

export const dayMuscles = (day: ProgramDay, ex: ReturnType<typeof useApp>['ex']) => { const l: Record<string, number> = {}; for (const i of day.items) { const e = ex(i.exerciseId); if (!e || e.pattern === 'mobility') continue; e.primary.forEach((m) => { l[m] = 1; }); e.secondary.forEach((m) => { l[m] = Math.max(l[m] ?? 0, 0.35); }); } return l; };

export default function Today() {
  const { profile, prefs, ex, library, account, catalog } = useApp(); const nav = useNavigate(); const today = toDate(Date.now()); const [pick, setPick] = useState(false); const sync = useSync();
  const d = useLiveQuery(async () => {
    const [program, active, weekSessions, sleep, rec, meals, target, recs, allSets, allSessions] = await Promise.all([activeProgram(), activeSession(), range('session', weekStart(today), today), byA('sleep', today), byA('recovery', today), byA('meal', today), all('nutritionTarget'), byB('recommendation', 'open'), all('set'), all('session')]);
    const day = program ? await upNext(program) : null; const last = allSessions.filter((s) => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt)[0];
    return { program, active, day, last, week: weekSessions.filter((s) => s.status === 'done').length, sleep: sleep[0] ?? null, rec: rec[0] ?? null, meals, target: target.filter((x) => x.from <= today).sort((a, b) => b.from.localeCompare(a.from))[0] ?? null, recs, trained: lastTrained(allSets as SetRow[], new Map(allSessions.map((s) => [s.id, s])), ex) };
  }, [today, ex]);
  if (!d || !profile) return null;
  const h = new Date().getHours(); const hello = h < 5 ? t('לילה טוב', 'Good night') : h < 12 ? t('בוקר טוב', 'Good morning') : h < 18 ? t('צהריים טובים', 'Good afternoon') : t('ערב טוב', 'Good evening');
  const go = async (day: ProgramDay) => { await startWorkout({ program: d.program!, day }, profile.gymId); nav('/workout'); };
  const minHours = profile.principles.minHoursBetweenDirect ?? 48; const conflicts = d.day ? recoveryConflicts(d.day, d.trained, library, minHours, Date.now()) : [];
  const muscles = d.day ? dayMuscles(d.day, ex) : {}; const ready = readiness(d.sleep, d.rec, Object.keys(muscles) as never[]); const eaten = sum(d.meals.map(mealTotal));
  const minutes = d.day ? Math.round((d.day.items.reduce((s, i) => { const e = ex(i.exerciseId); if (!e) return s; const p = prescribe(profile, e, e.id); return s + itemMinutes(i, i.restSec ?? (e.compound ? p.restCompound : p.restIsolation), e.compound); }, 5)) / 5) * 5 : 0;
  const important = d.recs.filter((r) => r.kind !== 'volume').sort((a, b) => b.createdAt - a.createdAt).slice(0, 2);
  return <main className="page">
    <header><div><p className="sub">{fmtDay(today)}</p><h1>{hello}{profile.name && `, ${profile.name}`}</h1></div><div className="row" style={{ gap: 0 }}>
      {account && (sync.status === 'offline' || sync.status === 'error' || sync.status === 'signed_out') && <Link to="/settings/account" className="icon-btn" aria-label={t(`לא מסונכרן, ${sync.pending} שינויים שמורים במכשיר`, `Not synced, ${sync.pending} changes saved on device`)}><CloudOff size={20} className="warn" /></Link>}
      <Link to="/settings" className="icon-btn" aria-label={t('הגדרות', 'Settings')}><Settings size={22} /></Link></div></header>

    {d.active ? <section className="card hero"><div><p className="sub">{t('אימון פתוח', 'Workout in progress')}</p><h2>{localName(d.active.name, getLang())}</h2></div><button className="btn primary block" onClick={() => nav('/workout')}><Play size={18} fill="currentColor" />{t('להמשיך', 'Continue')}</button></section>
      : d.day && d.program ? <section className="card hero" aria-labelledby="next">
        <div><p className="sub">{t('האימון הבא', 'Up next')}</p><h2 id="next">{localName(d.day.name, getLang())}</h2><p className="sub">{t(`${d.day.items.length} תרגילים`, `${d.day.items.length} exercises`)} · {t(`כ-${minutes} דקות`, `about ${minutes} min`)}{d.last && <> · {t('אימון אחרון', 'last workout')} {ago(Math.round((new Date(`${today}T12:00`).getTime() - new Date(`${d.last.date}T12:00`).getTime()) / 864e5))}</>}</p></div>
        <BodyMap level={muscles} />
        {conflicts.length > 0 && <p className="sub row" style={{ alignItems: 'flex-start' }}><TriangleAlert size={16} className="warn" style={{ flex: 'none', marginTop: 3 }} aria-hidden /><span>{t(`${conflicts.map((c) => tl(MUSCLE[c.muscle])).join(', ')}: עבודה ישירה לפני ${Math.min(...conflicts.map((c) => c.hours))} שעות. אפשר להתאמן אם מרגישים מאוששים.`, `${conflicts.map((c) => tl(MUSCLE[c.muscle])).join(', ')}: trained ${Math.min(...conflicts.map((c) => c.hours))}h ago. Fine to train if you feel recovered.`)}</span></p>}
        <button className="btn primary block" onClick={() => void go(d.day!)}><Play size={18} fill="currentColor" />{t('להתחיל אימון', 'Start workout')}</button>
        <button className="link" style={{ justifyContent: 'center' }} onClick={() => setPick(true)}>{t('אימון אחר', 'Another workout')}</button>
      </section> : <section className="card empty"><p>{t('אין תוכנית פעילה.', 'No active program.')}</p><Link className="btn primary" to="/training">{t('לבחור או לבנות תוכנית', 'Choose or build one')}</Link><button className="link" onClick={async () => { await startWorkout({ name: t('אימון חופשי', 'Open workout'), items: [] }); nav('/workout'); }}>{t('אימון בלי תוכנית', 'Train without a program')}</button></section>}

    {catalog?.announcement && <p className="note">{tl(catalog.announcement)}</p>}
    <InstallHint />
    {ready.level === 'low' && <section className="card stack"><div className="row"><Moon size={18} aria-hidden /><h3>{t('ההתאוששות נמוכה מהרגיל', 'Recovery is lower than usual')}</h3></div><p className="sub">{ready.reasons.map(tl).join(' · ')}</p><ul className="stack-s sub">{ready.options.map((o) => <li key={o.en}>• {tl(o)}</li>)}</ul></section>}
    {important.length > 0 && <Section title={t('שווה תשומת לב', 'Worth your attention')} action={d.recs.length > important.length ? <Link className="link" to="/recommendations">{t(`כל ה-${d.recs.length}`, `All ${d.recs.length}`)}</Link> : undefined}>{important.map((r) => <RecCard key={r.id} r={r} />)}</Section>}

    <div className="pair">
      <Link to="/progress" className="card metric" style={{ color: 'inherit' }}><span className="sub">{t('אימונים השבוע', 'Workouts this week')}</span><span className="num"><bdi dir="ltr">{d.week}<span className="sub"> / {Math.min(6, profile.daysPerWeek)}</span></bdi></span></Link>
      {prefs.modules.recovery && <Link to="/recovery" className="card metric" style={{ color: 'inherit' }}><span className="sub">{t('שינה', 'Sleep')}</span>{d.sleep ? <span className="num">{hm(d.sleep.minutes)}</span> : <span className="link">{t('לתעד', 'Log')} <Forward /></span>}</Link>}
      {prefs.modules.nutrition && <Link to="/nutrition" className="card stack-s" style={{ color: 'inherit', gridColumn: '1 / -1' }}><div className="row between"><span className="sub">{t('תזונה היום', 'Nutrition today')}</span><Forward /></div>
        {d.target ? <><div className="row between"><span className="num" style={{ fontSize: '1.4rem', fontWeight: 660 }}><Num>{num(eaten.kcal)}</Num> <span className="sub">/ {num(d.target.macros.kcal)} {t('קק״ל', 'kcal')}</span></span><span className="sub">{t('חלבון', 'Protein')} <Num>{num(eaten.protein)}/{num(d.target.macros.protein)}</Num></span></div><div className="bar"><i style={{ width: `${Math.min(100, (eaten.kcal / d.target.macros.kcal) * 100)}%` }} /></div></> : <span className="link">{t('להגדיר יעד', 'Set a target')}</span>}</Link>}
    </div>

    <Sheet open={pick} onClose={() => setPick(false)} title={t('איזה אימון?', 'Which workout?')}><div className="list">{d.program?.days.map((x) => <button key={x.id} onClick={() => void go(x)}><span className="grow"><span className="b">{localName(x.name, getLang())}</span><span className="cap trunc" style={{ display: 'block' }}>{x.items.map((i) => { const e = ex(i.exerciseId); return e ? tl(e.name) : ''; }).join(', ')}</span></span><Forward /></button>)}<button onClick={async () => { await startWorkout({ name: t('אימון חופשי', 'Open workout'), items: [] }); toast(t('מוסיפים תרגילים תוך כדי', 'Add exercises as you go')); nav('/workout'); }}><span className="grow b">{t('אימון חופשי', 'Open workout')}</span><Forward /></button></div></Sheet>
  </main>;
}
