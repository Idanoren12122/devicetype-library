import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { Check } from 'lucide-react';
import type { BodyMeasure, NutritionTarget, Profile, WithId } from '../../../../shared/model';
import { CARE_TEXT, type Comparison, type EnergyGoal, activeTarget, calibrationOf, compareGoals, eligibility } from '../../../../shared/engine/nutrition';
import { addDays, daysBetween } from '../../../../shared/engine/util';
import { DEFAULT_PROFILE, useApp } from '../../../lib/app';
import { all, range } from '../../../lib/db';
import { ago, fmtDate, num, t, tl, toUnit, unitName, wNum } from '../../../lib/i18n';
import { Forward, Num, Page, Sheet, Toggle, toast } from '../../../ui/kit';
import { activate } from './actions';
import { Calibrate } from './calibrate';
import { How } from './how';
import { type Draft, Fields, PARTS, type Part, draftOf, jobName, perText, problem, save, today } from './inputs';
import { Manual } from './manual';
import { Trend } from './trend';
import './targets.css';

export const GOAL_NAME = (g: Profile['bodyGoal']) => ({ lose: t('חיטוב', 'Fat loss'), maintain: t('שמירה', 'Maintain'), gain: t('מסה', 'Muscle gain'), track: t('מעקב בלבד', 'Track only') })[g];
export interface Data { body: WithId<BodyMeasure>[]; targets: WithId<NutritionTarget>[]; workouts: number }
const errText = () => t('השמירה לא הצליחה. אפשר לנסות שוב.', 'Saving failed. Please try again.');

function GoalStep({ onPick }: { onPick: (g: Profile['bodyGoal']) => void }) {
  const G: [Profile['bodyGoal'], string, string][] = [['lose', t('חיטוב הדרגתי', 'Gradual fat loss'), t('לרדת לאט ולשמור על השריר', 'Lose slowly and keep muscle')], ['maintain', t('שמירה על המשקל', 'Maintain weight'), t('ניטרלי, גם כשמתחזקים', 'Neutral, also while getting stronger')], ['gain', t('מסה הדרגתית', 'Gradual muscle gain'), t('תוספת קטנה לצד אימוני כוח', 'A small surplus alongside lifting')], ['track', t('מעקב בלבד', 'Track only'), t('יומן אכילה בלי יעד מספרי', 'A food diary with no target')]];
  return <div className="tg-step"><h2>{t('מה מטרת התזונה שלך כרגע?', 'What is your nutrition goal right now?')}</h2><p className="sub">{t('היא נפרדת ממטרת האימון. אפשר להתחזק גם בשמירה על המשקל.', 'It is separate from your training goal. You can get stronger while maintaining weight.')}</p><div className="pick tg-pick">{G.map(([k, n, s]) => <button key={k} onClick={() => onPick(k)}><span>{n}<span className="cap">{s}</span></span><Forward /></button>)}</div></div>;
}

/** Asks only what is missing, a little at a time. Every step is saved, so leaving half-way loses nothing. */
function Wizard({ p, d: data, onDone }: { p: Profile; d: Data; onDone: () => void }) {
  const { setProfile } = useApp(); const seen = useMemo(() => compareGoals({ profile: p, body: data.body, today: today() }).weight, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<Draft>(() => draftOf(p, seen, true)); const [step, setStep] = useState(0); const [err, setErr] = useState<string | null>(null);
  const steps = useMemo(() => { const e = eligibility(p, seen, today()); const about: Part[] = [...(p.birthDate ? [] : ['birth' as const]), 'care'], body: Part[] = [...(p.sex === 'unspecified' ? ['sex' as const] : []), ...(p.heightCm === null || e.missing.includes('check_numbers') ? ['height' as const] : []), ...(e.weightAgeDays !== null && e.weightAgeDays <= 14 && !e.missing.includes('check_numbers') ? [] : ['weight' as const])]; const m = p.movement;
    return [{ title: t('קצת עליך', 'About you'), parts: about }, { title: t('נתוני גוף', 'Body details'), parts: body }, { title: t('יום רגיל', 'A typical day'), parts: ['job' as const, ...(m?.steps == null ? ['steps' as const] : [])] }, { title: t('פעילות', 'Activity'), parts: ['training' as const, ...(m?.otherMinutesPerWeek == null ? ['other' as const] : [])] }].filter((s) => s.parts.length); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (x: Partial<Draft>) => { setErr(null); setDraft((o) => ({ ...o, ...x })); };
  if (step === 0) return <GoalStep onPick={(g) => { if (g === 'track') void activate(null, 'track').then((undo) => { toast(t('נשמר. היומן פתוח בלי יעד.', 'Saved. The diary is open with no target.'), undo); onDone(); }).catch(() => toast(errText())); else void setProfile({ bodyGoal: g }).then(() => setStep(1)).catch(() => toast(errText())); }} />;
  const s = steps[step - 1]!;
  const next = async () => {
    const bad = s.parts.map((x) => problem(draft, x)).find(Boolean); if (bad) { setErr(bad); return; }
    try { await save(draft, s.parts, seen, setProfile, data.body); } catch { setErr(errText()); return; }
    const stop = s.parts.includes('care') && eligibility({ ...p, birthDate: draft.birthDate, care: draft.care ?? [] }, null, today()).status === 'track_only'; if (stop || step === steps.length) onDone(); else { setStep(step + 1); scrollTo(0, 0); }
  };
  return <form className="tg-step" key={step} noValidate onSubmit={(e) => { e.preventDefault(); void next(); }}>
    <div className="tg-dots" role="img" aria-label={t(`שלב ${step} מתוך ${steps.length}`, `Step ${step} of ${steps.length}`)}>{steps.map((x, i) => <i key={x.title} className={i < step ? 'on' : ''} />)}</div><h2>{s.title}</h2>
    {s.parts.includes('training') && data.workouts >= 4 && <p className="sub">{t(`ביומן שלך יש בממוצע ${num(data.workouts / 4, 1)} אימונים בשבוע בחודש האחרון.`, `Your log shows ${num(data.workouts / 4, 1)} workouts a week on average over the last month.`)}</p>}
    <Fields parts={s.parts} d={draft} set={set} />{err && <p className="note danger" role="alert">{err}</p>}
    <div className="stack-s"><button className="btn primary block" type="submit">{step === steps.length ? t('לחישוב', 'Calculate') : t('המשך', 'Continue')}</button><button type="button" className="link" style={{ justifySelf: 'center' }} onClick={() => { setErr(null); setStep(step - 1); }}>{t('חזרה', 'Back')}</button></div></form>;
}

/** Three goals from one calculation. Exactly one can be active. */
export function Goals({ c, active, pick, hide, onChoose }: { c: Comparison; pick: Profile['bodyGoal']; active: NutritionTarget | null; hide: boolean; onChoose: (g: EnergyGoal) => void }) {
  return <div className="tg-wrap"><div className="tg">{c.options.map((o) => {
    const on = active?.mode === 'auto' && active.goal === o.goal; const x = on ? active : o.target; const pace = Math.abs(o.weeklyKg);
    return <article key={o.goal} className={`tg-col${on ? ' on' : ''}`} aria-label={GOAL_NAME(o.goal)}>
      <h3 aria-level={2}>{on && <Check size={16} aria-hidden />}{GOAL_NAME(o.goal)}</h3>
      {o.available || on ? <>
        {hide ? <span className="sub">{o.goal === 'maintain' ? t('כמו ההוצאה', 'Same as spending') : t(`${num(o.changePct)}% ${o.goal === 'lose' ? 'פחות' : 'יותר'}`, `${num(o.changePct)}% ${o.goal === 'lose' ? 'less' : 'more'}`)}</span> : <div><Num className="tg-kcal">{num(x.macros.kcal)}</Num><span className="tg-unit">{t('קק״ל ליום', 'kcal a day')}</span></div>}
        <span className="tg-range">{!hide && x.range && <>{t('טווח', 'Range')} <Num>{num(x.range.low)}–{num(x.range.high)}</Num></>}</span>
        <dl className="tg-mac">{([[t('חלבון', 'Protein'), x.macros.protein], [t('פחמימות', 'Carbs'), x.macros.carbs], [t('שומן', 'Fat'), x.macros.fat]] as const).map(([n, v]) => <div key={n}><dt>{n}</dt><dd><Num>{num(v)}</Num><span className="sr"> {t('גרם', 'g')}</span></dd></div>)}<span className="cap" aria-hidden style={{ color: 'var(--ink-2)' }}>{t('גרם ליום', 'grams a day')}</span></dl>
        <p className="tg-why">{o.goal === 'maintain' ? t('לאכול בערך כמו ההוצאה.', 'Eat about what you spend.') : <>{!hide && t(`${num(o.changePct)}% ${o.goal === 'lose' ? 'מתחת' : 'מעל'} לשמירה. `, `${num(o.changePct)}% ${o.goal === 'lose' ? 'below' : 'above'} maintenance. `)}{t('בערך', 'About')} <Num>{num(Math.round(toUnit(pace) * 10) / 10 || 0.1, 1)}</Num> {t(`${unitName()} בשבוע בהתחלה.`, `${unitName()} a week at first.`)}</>}</p>
        {on ? <span className="tg-now">{t('היעד שלך', 'Your target')}</span> : <button className={`btn${!active && o.goal === pick ? ' primary' : ''}`} onClick={() => onChoose(o.goal)} aria-label={`${t('בחירת יעד', 'Choose target')}: ${GOAL_NAME(o.goal)}`}>{t('בחירת יעד', 'Choose')}</button>}
      </> : <p className="tg-why" style={{ gridRow: 'span 5' }}>{tl(o.conflicts[0]!.text)}</p>}
    </article>; })}</div></div>;
}

export default function Targets() {
  const { profile } = useApp(); const day = today(); const [again, setAgain] = useState(false);
  const data = useLiveQuery(async (): Promise<Data> => { const [body, targets, ses] = await Promise.all([all('body'), all('nutritionTarget'), range('session', addDays(day, -27), day)]); return { body, targets, workouts: ses.filter((s) => s.status === 'done').length }; }, [day]);
  const p: Profile = profile ?? DEFAULT_PROFILE; const title = t('כמה לאכול ביום?', 'How much to eat a day?'); if (!data) return <Page title={title} back="/nutrition"><div className="card" aria-busy="true" style={{ minHeight: 240 }} /></Page>;
  const active = activeTarget(data.targets, p, day); const barred = eligibility(p, null, day).status === 'track_only'; const asked = p.movement?.trainingPerWeek != null && p.movement?.otherMinutesPerWeek != null;
  if (again || (!barred && !active && !asked && p.bodyGoal !== 'track')) return <Page title={title} back="/nutrition"><Wizard key="w" p={p} d={data} onDone={() => { setAgain(false); scrollTo(0, 0); }} /></Page>;
  return <Page title={title} back="/nutrition"><Main p={p} data={data} active={active} barred={barred} restart={() => setAgain(true)} /></Page>;
}

function Main({ p, data, active, barred, restart }: { p: Profile; data: Data; active: WithId<NutritionTarget> | null; barred: boolean; restart: () => void }) {
  const { prefs, setPrefs } = useApp(); const [sheet, setSheet] = useState<'how' | 'edit' | 'manual' | null>(null); const day = today(); const hide = prefs.hideCalories;
  const c = useMemo(() => compareGoals({ profile: p, body: data.body, today: day, calibration: calibrationOf(data.targets.filter((x) => x.from <= day).sort((a, b) => a.from.localeCompare(b.from)).at(-1)) }), [p, data, day]);
  const track = p.bodyGoal === 'track' && !active; const fixed = active && active.mode !== 'auto' ? active : null; const mine = active?.mode === 'auto' ? c.options.find((o) => o.goal === active.goal) : undefined; const close = () => setSheet(null);
  const choose = async (g: EnergyGoal) => { const o = c.options.find((q) => q.goal === g)!; try { const undo = await activate(o.target, g); toast(t(`היעד עודכן: ${GOAL_NAME(g)}`, `Target set: ${GOAL_NAME(g)}`), undo); } catch { toast(errText()); } };
  const stop = async () => { try { const undo = await activate(null, 'track'); toast(t('היומן ממשיך בלי יעד', 'The diary goes on without a target'), undo); } catch { toast(errText()); } };
  const rows = <div className="list">
    {!barred && c.expenditure && !track && <button onClick={() => setSheet('how')}><span className="grow">{t('איך חישבנו?', 'How did we calculate?')}</span><Forward /></button>}
    <button onClick={() => setSheet('edit')}><span className="grow">{t('הנתונים שלי', 'My details')}{!barred && !track && c.weight && <span className="cap" style={{ display: 'block' }}><Num>{wNum(c.weight.kg)}</Num> {unitName()}, {ago(c.eligibility.weightAgeDays!)} · {jobName(p.activity)} · {p.movement?.trainingPerWeek == null ? t('אימונים לפי התוכנית', 'workouts from the plan') : p.movement.trainingPerWeek === 0 ? perText(0) : <><Num>{perText(p.movement.trainingPerWeek)}</Num> {t('אימונים בשבוע', 'workouts a week')}</>}</span>}</span><Forward /></button>
    <button onClick={() => setSheet('manual')}><span className="grow">{barred ? t('יעד שקיבלת מאיש מקצוע', 'A target from a professional') : t('יעד ידני או מאיש מקצוע', 'Manual or professional target')}</span><Forward /></button>
    <Toggle label={t('הסתרת קלוריות', 'Hide calories')} hint={t('בכל מסכי התזונה', 'On all food screens')} on={hide} onChange={(v) => void setPrefs({ hideCalories: v })} />
    {!barred && !track && active && <button onClick={() => void stop()}><span className="grow">{t('מעבר למעקב בלי יעד', 'Switch to tracking without a target')}</span></button>}
  </div>;
  return <>
    {fixed && <section className="card stack-s"><span className="sub">{fixed.mode === 'professional' ? t('היעד שלך, מאיש מקצוע', 'Your target, from a professional') : t('היעד הידני שלך', 'Your manual target')}</span>{!hide && <span className="tg-hero"><span className="big"><Num>{num(fixed.macros.kcal)}</Num> <small>{t('קק״ל', 'kcal')}</small></span></span>}<span className="sub">{t('חלבון', 'Protein')} <Num>{num(fixed.macros.protein)}</Num> · {t('פחמימות', 'Carbs')} <Num>{num(fixed.macros.carbs)}</Num> · {t('שומן', 'Fat')} <Num>{num(fixed.macros.fat)}</Num> {t('גרם', 'g')}</span></section>}
    {barred ? <section className="card stack"><h2>{t('יומן בלי יעד אוטומטי', 'A diary without an automatic target')}</h2>{c.eligibility.care.map((k) => <p key={k}>{tl(CARE_TEXT[k])}</p>)}<Link className="btn primary block" to="/nutrition">{t('ליומן', 'Open the diary')}</Link></section>
      : track ? <section className="card stack"><h2>{t('מעקב בלי יעד', 'Tracking without a target')}</h2><p className="sub">{t('היומן מסכם מה אכלת, בלי מספר לרדוף אחריו.', 'The diary sums up what you ate, with no number to chase.')}</p><button className="btn primary block" onClick={restart}>{t('לחישוב יעד', 'Work out a target')}</button></section>
        : c.eligibility.status === 'incomplete' ? <Missing p={p} data={data} c={c} />
          : <>
            {!hide && <div className="tg-hero"><span className="sub">{t('ההוצאה היומית המשוערת שלך', 'Your estimated daily expenditure')}</span><span className="big"><Num>≈{num(Math.round(c.expenditure!.total / 10) * 10)}</Num> <small>{t('קק״ל', 'kcal')}</small></span><span className="cap">{t('סביר שהיא בין', 'Likely between')} <Num>{num(c.expenditure!.range.low)}</Num> {t('ל־', 'and ')}<Num>{num(c.expenditure!.range.high)}</Num></span></div>}
            <Goals c={c} active={active} pick={mine || c.options.some((o) => o.goal === p.bodyGoal && o.available) ? p.bodyGoal : 'maintain'} hide={hide} onChoose={(g) => void choose(g)} />
            {mine && active && mine.available && Math.abs(mine.target.macros.kcal - active.macros.kcal) >= Math.max(50, active.macros.kcal * 0.025) && <div className="note stack-s"><p>{hide ? t('הנתונים השתנו מאז שנקבע היעד.', 'Your details changed since the target was set.') : <>{t('הנתונים השתנו מאז שנקבע היעד. לפי הנתונים של היום הוא', 'Your details changed since the target was set. With today’s details it is')} <Num className="b">{num(mine.target.macros.kcal)}</Num> {t('קק״ל', 'kcal')}.</>}</p><button className="link" onClick={() => void choose(mine.goal)}>{t('עדכון היעד', 'Update the target')}</button></div>}
            {mine && !mine.available && <p className="note">{tl(mine.conflicts[0]!.text)}</p>}
            {c.options.filter((o) => o.available).flatMap((o) => o.conflicts.map((q) => <p key={o.goal + q.code} className="sub" style={{ paddingInline: 4 }}><b>{GOAL_NAME(o.goal)}</b>: {tl(q.text)}</p>))}
          </>}
    {rows}
    {!p.care?.includes('eating_disorder') && <Trend body={data.body} />}
    {active?.mode === 'auto' && <Calibrate active={active} p={p} hide={hide} edit={() => setSheet('edit')} />}
    <How open={sheet === 'how'} onClose={close} c={c} p={p} hide={hide} />
    {sheet === 'edit' && <Edit p={p} data={data} c={c} onClose={close} />}
    {sheet === 'manual' && <Manual p={p} c={c} active={active} barred={barred} onClose={close} />}
  </>;
}
const PART_OF = { birth: 'birth', height: 'height', weight: 'weight', weight_stale: 'weight' } as const;
function Missing({ p, data, c }: { p: Profile; data: Data; c: Comparison }) {
  const { setProfile } = useApp(); const parts = [...new Set(c.eligibility.missing.flatMap((m): Part[] => (m === 'check_numbers' ? ['height', 'weight'] : [PART_OF[m]])))]; const [d, setD] = useState(() => draftOf(p, c.weight, false)); const [err, setErr] = useState<string | null>(null); const e = c.eligibility;
  const go = async () => { const bad = parts.map((x) => problem(d, x)).find(Boolean); if (bad) { setErr(bad); return; } try { await save(d, parts, c.weight, setProfile, data.body); } catch { setErr(errText()); } };
  return <form className="card stack" noValidate onSubmit={(x) => { x.preventDefault(); void go(); }}><h2>{e.missing.includes('weight_stale') ? t('צריך שקילה עדכנית', 'A recent weigh-in is needed') : e.missing.includes('check_numbers') ? t('כדאי לבדוק את המספרים', 'Please check the numbers') : t('חסר פרט אחד או שניים', 'A detail or two is missing')}</h2>
    <p className="sub">{e.missing.includes('weight_stale') && c.weight ? t(`השקילה האחרונה היא מ־${fmtDate(c.weight.date)}, לפני ${daysBetween(c.weight.date, today())} ימים. מאז המשקל יכול היה להשתנות.`, `The last weigh-in is from ${fmtDate(c.weight.date)}, ${daysBetween(c.weight.date, today())} days ago. Weight may have changed since.`) : e.missing.includes('check_numbers') ? t('הגובה והמשקל לא מסתדרים יחד. אולי נפלה טעות בהקלדה.', 'Height and weight do not fit together. There may be a typo.') : t('בלי זה אי אפשר לחשב הוצאה. היומן עובד גם בלי יעד.', 'Expenditure cannot be worked out without it. The diary works without a target too.')}</p>
    <Fields parts={parts} d={d} set={(x) => { setErr(null); setD((o) => ({ ...o, ...x })); }} />{err && <p className="note danger" role="alert">{err}</p>}<button className="btn primary block">{t('שמירה', 'Save')}</button></form>;
}
function Edit({ p, data, c, onClose }: { p: Profile; data: Data; c: Comparison; onClose: () => void }) {
  const { setProfile } = useApp(); const [d, setD] = useState(() => draftOf(p, c.weight, false)); const [err, setErr] = useState<string | null>(null);
  const track = p.bodyGoal === 'track' || c.eligibility.status === 'track_only'; const parts: Part[] = track ? ['birth', 'care'] : PARTS;
  // Fields that were never filled stay optional here; only wrong values stop the save.
  const go = async () => { const ask = parts.filter((x) => !(['birth', 'height', 'weight', 'training', 'other'].includes(x) && { birth: d.birthDate, height: d.heightCm, weight: d.kg, training: d.per, other: d.other }[x as 'birth'] === null)); const bad = ask.map((x) => problem(d, x)).find(Boolean); if (bad) { setErr(bad); return; } try { await save(d, ask, c.weight, setProfile, data.body); toast(t('נשמר', 'Saved')); onClose(); } catch { setErr(errText()); } };
  return <Sheet open onClose={onClose} title={t('הנתונים שלי', 'My details')}><form className="stack-l" noValidate onSubmit={(e) => { e.preventDefault(); void go(); }}><Fields parts={parts} d={d} set={(x) => { setErr(null); setD((o) => ({ ...o, ...x })); }} />{err && <p className="note danger" role="alert">{err}</p>}<div className="stack-s"><button className="btn primary block">{t('שמירה', 'Save')}</button><p className="cap center">{t('היעד הפעיל לא משתנה עד שבוחרים לעדכן אותו.', 'The active target does not change until you choose to update it.')}</p></div></form></Sheet>;
}
