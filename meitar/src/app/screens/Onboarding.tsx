import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Goal, L10n, Profile, Program } from '../../shared/model';
import { AREAS, EQUIPMENT, GOALS } from '../../shared/model';
import { METHODS, PRIORITY } from '../../shared/content/templates';
import { generateProgram, localName } from '../../shared/engine/planner';
import { toDate } from '../../shared/engine/util';
import { DEFAULT_PROFILE, useApp } from '../lib/app';
import { put } from '../lib/db';
import { fmtDate, getLang, t, tl } from '../lib/i18n';
import { AREA, DAYS, EQUIP, EXP, GOAL, MUSCLE } from '../lib/names';
import { addProgram, uid } from '../lib/training';
import { Chip, Field, Num, Seg, Toggle } from '../ui/kit';
import Intro from '../intro/Intro';

const HINT: Record<Goal, L10n> = { hypertrophy: { he: 'להגדיל שריר', en: 'Build size' }, strength: { he: 'להרים יותר', en: 'Lift heavier' }, endurance: { he: 'יותר חזרות לפני עייפות', en: 'More reps before fatigue' }, performance: { he: 'כוח מתפרץ וספורט', en: 'Power and sport' }, recomposition: { he: 'פחות שומן, שריר נשמר או גדל', en: 'Less fat, muscle kept or gained' }, health: { he: 'להרגיש טוב ולהתמיד', en: 'Feel good and keep going' }, mobility: { he: 'טווחי תנועה טובים יותר', en: 'Better range of motion' } };
type Step = 'goal' | 'exp' | 'time' | 'gear' | 'limits' | 'focus' | 'method' | 'plan';
const STEPS: Step[] = ['goal', 'exp', 'time', 'gear', 'limits', 'focus', 'method', 'plan'];

export default function Onboarding() {
  const { profile, setProfile, library, catalog, account } = useApp(); const nav = useNavigate();
  const [i, setI] = useState(-1); const [p, setP] = useState<Profile>(() => ({ ...DEFAULT_PROFILE, ...profile, name: profile?.name || account?.name || '', goals: profile?.onboardedAt ? profile.goals : [] })); const [method, setMethod] = useState('evidence'); const [busy, setBusy] = useState(false);
  // Leave as soon as the app sees a finished profile: after the last step, or when an existing account's data arrives late.
  useEffect(() => { if (profile?.onboardedAt) nav('/', { replace: true }); }, [profile?.onboardedAt, nav]);
  const set = (c: Partial<Profile>) => setP({ ...p, ...c });
  const step = STEPS[i]; const full = useMemo<Profile>(() => ({ ...p, goals: p.goals.length ? p.goals : ['health'], principles: METHODS.find((m) => m.id === method)?.principles ?? {} }), [p, method]);
  const program = useMemo<Program | null>(() => (step === 'plan' ? generateProgram(full, { library, catalog: method === 'evidence' ? catalog?.principles : undefined, uid, now: Date.now() }) : null), [step, full, library, catalog, method]);
  const finish = async (withProgram: boolean) => {
    if (busy) return; setBusy(true); const now = Date.now(); const { id: _, ...clean } = { id: '', ...full };
    if (withProgram && program) await addProgram(program); await put('goalLog', uid(), { date: toDate(now), at: now, goals: full.goals, bodyGoal: full.bodyGoal, note: '' }); await setProfile({ ...clean, onboardedAt: now });
  };
  if (i < 0) return <Intro onStart={() => setI(0)} />;

  const tog = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const V: Record<Step, { title: string; sub?: string; body: ReactNode; ok?: boolean }> = {
    goal: { title: t('מה הכי חשוב לך להשיג כרגע?', 'What matters most to you right now?'), sub: t('אפשר לבחור כמה. הראשון שנבחר הוא העיקרי. תזונה היא יעד נפרד.', 'Pick one or more. The first is the main one. Nutrition is a separate goal.'), ok: p.goals.length > 0,
      body: <div className="pick">{GOALS.map((g) => { const n = p.goals.indexOf(g); return <button key={g} aria-pressed={n >= 0} onClick={() => set({ goals: tog(p.goals, g) })}><span><span style={{ display: 'block' }}>{tl(GOAL[g])}</span><span className="cap">{tl(HINT[g])}</span></span>{n >= 0 && <span className="rank">{n + 1}</span>}</button>; })}</div> },
    exp: { title: t('כמה זמן יש לך ניסיון באימוני כוח?', 'How long have you been lifting?'), body: <><div className="pick">{(['beginner', 'intermediate', 'advanced'] as const).map((e) => <button key={e} aria-pressed={p.experience === e} onClick={() => set({ experience: e })}>{tl(EXP[e])}</button>)}</div><Field label={t('איך לקרוא לך? (לא חובה)', 'What should we call you? (optional)')}><input value={p.name} maxLength={40} autoComplete="given-name" onChange={(e) => set({ name: e.target.value })} /></Field></> },
    time: { title: t('כמה פעמים בשבוע זה מציאותי?', 'How many days a week is realistic?'), sub: t('כשאימון מתפספס ממשיכים מאותה נקודה, אז אין צורך להגזים.', 'A missed workout just waits its turn, so no need to overpromise.'), body: <><Seg label={t('ימים בשבוע', 'Days a week')} value={p.daysPerWeek} onChange={(v) => set({ daysPerWeek: v })} options={[1, 2, 3, 4, 5, 6].map((n) => [n, String(n)])} /><div className="stack-s"><span className="b">{t('כמה זמן לאימון?', 'How long per workout?')}</span><Seg label={t('דקות', 'Minutes')} value={p.sessionMinutes} onChange={(v) => set({ sessionMinutes: v })} options={[30, 45, 60, 75, 90].map((n) => [n, `${n}`])} /><span className="cap">{t('דקות', 'minutes')}</span></div><div className="stack-s"><span className="b">{t('ימים מועדפים (לא חובה)', 'Preferred days (optional)')}</span><div className="chips days">{DAYS.map((d, k) => <Chip key={k} on={p.preferredDays.includes(k)} onClick={() => set({ preferredDays: tog(p.preferredDays, k) })}>{tl(d)}</Chip>)}</div></div></> },
    gear: { title: t('איזה ציוד זמין לך?', 'What equipment do you have?'), ok: p.equipment.length > 0, body: <><div className="chips"><button className="chip" onClick={() => set({ equipment: DEFAULT_PROFILE.equipment })}>{t('חדר כושר מלא', 'Full gym')}</button><button className="chip" onClick={() => set({ equipment: ['dumbbell', 'bench', 'band', 'bodyweight'] })}>{t('בבית', 'Home')}</button><button className="chip" onClick={() => set({ equipment: ['bodyweight'] })}>{t('בלי ציוד', 'No equipment')}</button></div><div className="list">{EQUIPMENT.map((e) => <Toggle key={e} label={tl(EQUIP[e])} on={p.equipment.includes(e)} onChange={() => set({ equipment: tog(p.equipment, e) })} />)}</div></> },
    limits: { title: t('יש מגבלה שכדאי להתחשב בה?', 'Any limitation to work around?'), sub: t('נשמר פרטי ומשמש רק לבחירת תרגילים. זה לא תחליף לייעוץ רפואי.', 'Private, used only for choosing exercises. Not a substitute for medical advice.'), body: <><div className="chips">{AREAS.map((a) => <Chip key={a} on={p.limitations.some((l) => l.area === a)} onClick={() => set({ limitations: p.limitations.some((l) => l.area === a) ? p.limitations.filter((l) => l.area !== a) : [...p.limitations, { area: a, kind: 'range', severity: 'mild', note: '' }] })}>{tl(AREA[a])}</Chip>)}</div>{p.limitations.map((l) => { const up = (c: Partial<typeof l>) => set({ limitations: p.limitations.map((x) => (x.area === l.area ? { ...x, ...c } : x)) }); return <div key={l.area} className="card stack-s"><h3>{tl(AREA[l.area])}</h3><Seg label={t('סוג', 'Type')} value={l.kind} onChange={(k) => up({ kind: k })} options={[['range', t('טווח תנועה', 'Range')], ['pain', t('כאב', 'Pain')]]} /><Seg label={t('עוצמה', 'Severity')} value={l.severity} onChange={(k) => up({ severity: k })} options={[['mild', t('קלה', 'Mild')], ['significant', t('משמעותית', 'Significant')]]} /></div>; })}</> },
    focus: { title: t('משהו שחשוב לחזק יותר?', 'Anything to prioritise?'), sub: t('שרירים שנבחרו יופיעו מוקדם באימון.', 'Chosen muscles come earlier in the workout.'), body: <div className="chips">{PRIORITY.map((m) => <Chip key={m} on={p.priorityMuscles.includes(m)} onClick={() => set({ priorityMuscles: tog(p.priorityMuscles, m) })}>{tl(MUSCLE[m])}</Chip>)}</div> },
    method: { title: t('איך נוח לך להתאמן?', 'How do you like to train?'), body: <div className="pick">{METHODS.map((m) => <button key={m.id} aria-pressed={method === m.id} onClick={() => setMethod(m.id)} style={{ display: 'grid', gap: 4 }}><span className="b">{tl(m.name)}</span><span className="sub">{tl(m.text)}</span><span className="cap">{tl(m.for)}</span>{method === m.id && m.caution && <span className="cap">{tl(m.caution)}</span>}</button>)}</div> },
    plan: { title: t('התוכנית שלך', 'Your program'), sub: program ? localName(program.name, getLang()) : undefined, body: program && <><ul className="stack-s note">{program.rationale.map((r) => <li key={r.en}>{tl(r)}</li>)}</ul>{program.days.map((d) => <section key={d.id} className="stack-s"><h2>{localName(d.name, getLang())}</h2><div className="list">{d.items.map((it) => { const e = library.find((x) => x.id === it.exerciseId)!; return <div key={it.id}><span className="grow">{tl(e.name)}</span><span className="sub"><Num>{it.sets} × {it.repMin === it.repMax ? it.repMin : `${it.repMin}–${it.repMax}`}</Num></span></div>; })}</div></section>)}<p className="cap">{t('הכול ניתן לעריכה, כבר עכשיו או בהמשך. נוצר ב-', 'Everything can be edited, now or later. Created ')}{fmtDate(Date.now())}</p></> },
  };
  const v = V[step!]; const last = step === 'plan';
  return <main className="ob"><div className="stack-s"><div className="row between"><button className="link" onClick={() => setI(i - 1)}>{t('חזרה', 'Back')}</button><button className="link" disabled={busy} onClick={() => (last ? void finish(false) : setI(i + 1))}>{last ? t('להמשיך בלי תוכנית', 'Continue without it') : t('דילוג', 'Skip')}</button></div><div className="bar" role="progressbar" aria-label={t('התקדמות', 'Progress')} aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={i + 1}><i style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} /></div></div>
    <div className="ob-step" key={step}><div className="stack-s"><h1>{v.title}</h1>{v.sub && <p className="sub">{v.sub}</p>}</div>{v.body}</div>
    <div className="ob-foot"><button className="btn primary" disabled={v.ok === false || busy} onClick={() => (last ? void finish(true) : setI(i + 1))}>{last ? t('מתאים לי', 'Looks good') : t('המשך', 'Continue')}</button></div></main>;
}
