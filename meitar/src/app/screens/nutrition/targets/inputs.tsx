import { useRef, useState } from 'react';
import type { BodyMeasure, Profile, WithId } from '../../../../shared/model';
import { type ActivityInput, type WeightNow, ageOn } from '../../../../shared/engine/nutrition';
import { daysBetween, toDate } from '../../../../shared/engine/util';
import { type Write, get, withoutId, write } from '../../../lib/db';
import { ago, fromUnit, t, toUnit, unitName } from '../../../lib/i18n';
import { uid } from '../../../lib/training';
import { Chip, Field, NumInput, Seg } from '../../../ui/kit';

export type Part = 'care' | 'birth' | 'sex' | 'height' | 'weight' | 'job' | 'steps' | 'training' | 'other';
export const PARTS: Part[] = ['birth', 'sex', 'height', 'weight', 'job', 'steps', 'training', 'other', 'care'];
export interface Draft { birthDate: string | null; sex: Profile['sex'] | null; heightCm: number | null; kg: number | null; date: string; job: Profile['activity'] | null; steps: number | null; stepsKnown: boolean; per: number | null; minutes: number | null; other: number | null; care: Profile['care'] | null }
export const today = () => toDate(Date.now());
/** `fresh` starts unanswered questions empty: a default in the profile is not an answer. */
export const draftOf = (p: Profile, w: WeightNow | null, fresh: boolean): Draft => ({
  birthDate: p.birthDate, sex: fresh && p.sex === 'unspecified' ? null : p.sex, heightCm: p.heightCm, kg: w && daysBetween(w.date, today()) <= 60 ? w.kg : null, date: w && daysBetween(w.date, today()) <= 60 ? w.date : today(),
  job: fresh ? null : p.activity, steps: p.movement?.steps ?? null, stepsKnown: !fresh || p.movement?.steps != null, per: p.movement?.trainingPerWeek ?? null, minutes: p.movement?.trainingMinutes ?? null, other: p.movement?.otherMinutesPerWeek ?? null, care: fresh && !p.care?.length ? null : (p.care ?? []),
});
export function problem(d: Draft, part: Part): string | null {
  const need = t('חסרה תשובה', 'An answer is missing');
  switch (part) {
    case 'birth': { if (!d.birthDate) return t('חסר תאריך לידה', 'Date of birth is missing'); const a = ageOn(d.birthDate, today()); return a < 5 || a > 110 ? t('כדאי לבדוק את תאריך הלידה', 'Please check the date of birth') : null; }
    case 'sex': return d.sex ? null : need;
    case 'height': return !d.heightCm ? t('חסר גובה', 'Height is missing') : null;
    case 'weight': return !d.kg ? t('חסר משקל', 'Weight is missing') : !d.date || d.date > today() ? t('כדאי לבדוק את תאריך השקילה', 'Please check the weigh-in date') : null;
    case 'job': return d.job ? null : need;
    case 'steps': return d.stepsKnown ? null : need;
    case 'training': return d.per === null ? need : d.per > 0 && !d.minutes ? t('כמה זמן נמשך אימון?', 'How long is a workout?') : null;
    case 'other': return d.other === null ? need : null;
    case 'care': return d.care ? null : need;
  }
}
/** Saves only the parts that were asked. A weigh-in goes to the body log, on the day it was measured. */
export async function save(d: Draft, parts: Part[], seen: WeightNow | null, setProfile: (p: Partial<Profile>) => Promise<void>, body: WithId<BodyMeasure>[]) {
  const has = (p: Part) => parts.includes(p); const cur = await get('profile', 'profile'); const m = cur?.movement ?? { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null }; const p: Partial<Profile> = {};
  if (has('birth')) p.birthDate = d.birthDate; if (has('sex') && d.sex) p.sex = d.sex; if (has('height')) p.heightCm = d.heightCm; if (has('job') && d.job) p.activity = d.job; if (has('care') && d.care) p.care = d.care;
  p.movement = { steps: has('steps') ? d.steps : m.steps, trainingPerWeek: has('training') ? d.per : m.trainingPerWeek, trainingMinutes: has('training') ? (d.per ? d.minutes : 0) : m.trainingMinutes, otherMinutesPerWeek: has('other') ? d.other : m.otherMinutesPerWeek };
  await setProfile(p);
  if (has('weight') && d.kg && (!seen || Math.abs(seen.kg - d.kg) >= 0.05 || seen.date !== d.date)) await logWeight(d.kg, d.date, body);
}
export async function logWeight(kg: number, date: string, body: WithId<BodyMeasure>[]) {
  const same = body.find((b) => b.date === date); const row: Write = same ? { type: 'body', id: same.id, data: { ...(withoutId(same) as BodyMeasure), weightKg: kg } } : { type: 'body', id: uid(), data: { date, weightKg: kg, fatPct: null, fatMethod: null, girths: {} } };
  await write([row]); return () => write([same ? { type: 'body', id: same.id, data: withoutId(same) as BodyMeasure } : { type: 'body', id: row.id, data: null }]);
}

export const JOBS: [Profile['activity'], () => string, () => string][] = [
  ['sedentary', () => t('ישיבה', 'Sitting'), () => t('משרד, לימודים, נהיגה', 'Office, studying, driving')],
  ['light', () => t('עמידה ומעט תנועה', 'Standing, some moving'), () => t('הוראה, חנות, מעבדה', 'Teaching, shop, lab')],
  ['moderate', () => t('על הרגליים', 'On my feet'), () => t('מלצרות, סיעוד, הדרכה', 'Waiting tables, nursing, guiding')],
  ['high', () => t('עבודה פיזית', 'Physical work'), () => t('מחסן, מוסך, הרכבות', 'Warehouse, garage, installation')],
  ['very_high', () => t('עבודה פיזית קשה', 'Heavy physical work'), () => t('בניין, חקלאות, סבלות', 'Construction, farming, hauling')],
];
const WALK: [number, () => string][] = [[3000, () => t('כמעט שלא', 'Hardly at all')], [4500, () => t('עד חצי שעה', 'Up to half an hour')], [6000, () => t('כשעה', 'About an hour')], [9000, () => t('כשעה וחצי', 'About an hour and a half')], [12000, () => t('שעתיים ומעלה', 'Two hours or more')]];
const PER: [number, string][] = [[1.5, '1–2'], [2.5, '2–3'], [3.5, '3–4'], [4.5, '4–5'], [6, '6+']];
export const perText = (n: number) => (n === 0 ? t('בלי אימוני כוח', 'No strength training') : `${PER.find(([v]) => v === n)?.[1] ?? n}`);
export const jobName = (a: ActivityInput['activity']) => JOBS.find(([k]) => k === a)![1]();
export const CARES = (): [Profile['care'][number], string][] => [['pregnant', t('היריון', 'Pregnancy')], ['breastfeeding', t('הנקה', 'Breastfeeding')], ['eating_disorder', t('הפרעת אכילה, בעבר או היום, או חשש ממנה', 'An eating disorder, past or present, or worry about one')], ['medical', t('מצב רפואי או תרופה שמשפיעים על תזונה', 'A medical condition or medicine that affects diet')]];

/** A different number is a new weigh-in, so it belongs to today unless a date was chosen. The earlier one stays in the log. */
export const reweigh = (kg: number | null, was: { kg: number | null; date: string }, chosen: string | null) => ({ kg, date: chosen ?? (kg !== null && was.kg !== null && Math.abs(kg - was.kg) < 0.05 ? was.date : today()) });
export function Fields({ parts, d, set }: { parts: Part[]; d: Draft; set: (p: Partial<Draft>) => void }) {
  const has = (p: Part) => parts.includes(p); const was = useRef({ kg: d.kg, date: d.date }); const dated = useRef(false); const [exact, setExact] = useState(d.steps !== null && !WALK.some(([v]) => v === d.steps));
  return <>
    {has('birth') && <Field label={t('תאריך לידה', 'Date of birth')}><input type="date" max={today()} min="1910-01-01" value={d.birthDate ?? ''} onChange={(e) => set({ birthDate: e.target.value || null })} /></Field>}
    {has('sex') && <div className="stack-s"><span className="sub b">{t('מין, לצורך הנוסחה', 'Sex, for the formula')}</span><Seg label={t('מין, לצורך הנוסחה', 'Sex, for the formula')} value={d.sex} onChange={(sex) => set({ sex })} options={[['female', t('נקבה', 'Female')], ['male', t('זכר', 'Male')], ['unspecified', t('לא לציין', 'Not stated')]]} /><p className="cap">{t('הנוסחה נמדדה בנפרד לנשים ולגברים. בלי לציין, הטווח פשוט רחב יותר.', 'The formula was measured separately for women and men. Without it, the range is simply wider.')}</p></div>}
    {(has('height') || has('weight')) && <div className="tg-two">
      {has('height') && <Field label={t('גובה בס״מ', 'Height in cm')}><NumInput value={d.heightCm} min={80} max={250} decimal onChange={(heightCm) => set({ heightCm })} /></Field>}
      {has('weight') && <Field label={`${t('משקל', 'Weight')} (${unitName()})`}><NumInput value={d.kg === null ? null : Math.round(toUnit(d.kg) * 10) / 10} decimal min={toUnit(20)} max={toUnit(400)} onChange={(v) => set({ ...reweigh(v === null ? null : fromUnit(v), was.current, dated.current ? d.date : null) })} /></Field>}
      {has('weight') && <Field label={`${t('מתי נמדד', 'Measured on')}${d.date && d.date <= today() ? ` (${ago(daysBetween(d.date, today()))})` : ''}`}><input type="date" max={today()} value={d.date} onChange={(e) => { dated.current = true; set({ date: e.target.value }); }} /></Field>}
    </div>}
    {has('job') && <div className="stack-s"><span className="sub b">{t('העבודה או הלימודים ביום רגיל', 'Work or study on a typical day')}</span><div className="pick tg-pick">{JOBS.map(([k, n, ex]) => <button key={k} type="button" aria-pressed={d.job === k} onClick={() => set({ job: k })}><span>{n()}<span className="cap">{ex()}</span></span></button>)}</div></div>}
    {has('steps') && <div className="stack-s"><span className="sub b">{t('כמה הולכים ברגל ביום רגיל?', 'How much walking on a typical day?')}</span><p className="cap">{t('בלי האימונים. גם הליכה בעבודה נחשבת.', 'Workouts excluded. Walking at work counts.')}</p>
      <div className="chips">{WALK.map(([v, n]) => <Chip key={v} on={!exact && d.stepsKnown && d.steps === v} onClick={() => { setExact(false); set({ steps: v, stepsKnown: true }); }}>{n()}</Chip>)}<Chip on={exact} onClick={() => { setExact(true); set({ steps: null, stepsKnown: false }); }}>{t('יש לי מספר צעדים', 'I know my steps')}</Chip><Chip on={!exact && d.stepsKnown && d.steps === null} onClick={() => { setExact(false); set({ steps: null, stepsKnown: true }); }}>{t('לא ידוע', 'Not sure')}</Chip></div>
      {exact && <Field label={t('צעדים ביום, בממוצע', 'Steps a day, on average')}><NumInput value={d.steps} max={60000} onChange={(steps) => set({ steps, stepsKnown: steps !== null })} /></Field>}</div>}
    {has('training') && <div className="stack-s"><span className="sub b">{t('כמה אימוני כוח בשבוע, במציאות?', 'How many strength workouts a week, realistically?')}</span><div className="chips"><Chip on={d.per === 0} onClick={() => set({ per: 0, minutes: 0 })}>{t('אין', 'None')}</Chip>{PER.map(([v, n]) => <Chip key={v} on={d.per === v} onClick={() => set({ per: v, minutes: d.minutes || null })}><bdi dir="ltr">{n}</bdi></Chip>)}{d.per !== null && d.per > 0 && !PER.some(([v]) => v === d.per) && <Chip on onClick={() => {}}>{d.per}</Chip>}</div>
      {!!d.per && <><span className="sub b" style={{ marginTop: 10 }}>{t('כמה דקות נמשך אימון?', 'How many minutes is a workout?')}</span><div className="chips">{[...new Set([30, 45, 60, 75, 90, 120, ...(d.minutes ? [d.minutes] : [])])].sort((a, b) => a - b).map((m) => <Chip key={m} on={d.minutes === m} onClick={() => set({ minutes: m })}>{m}</Chip>)}</div></>}</div>}
    {has('other') && <div className="stack-s"><span className="sub b">{t('פעילות נוספת, דקות בשבוע', 'Other activity, minutes a week')}</span><p className="cap">{t('רק מה שעוד לא נספר למעלה, למשל שחייה, אופניים או ריצה.', 'Only what is not counted above, like swimming, cycling or running.')}</p><div className="chips">{[...new Set([0, 60, 120, 180, 300, ...(d.other ? [d.other] : [])])].sort((a, b) => a - b).map((m) => <Chip key={m} on={d.other === m} onClick={() => set({ other: m })}>{m === 0 ? t('אין', 'None') : m}</Chip>)}</div></div>}
    {has('care') && <div className="stack-s"><span className="sub b">{t('יש משהו מהרשימה?', 'Does any of these apply?')}</span><p className="cap">{t('במצבים כאלה יעד צריך לבוא מאיש מקצוע. התשובה נשמרת רק בנתונים שלך.', 'In these situations a target should come from a professional. The answer stays in your own data.')}</p>
      <div className="pick tg-pick"><button type="button" aria-pressed={d.care?.length === 0} onClick={() => set({ care: [] })}>{t('לא, שום דבר', 'No, none')}</button>{CARES().map(([k, n]) => { const on = !!d.care?.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => set({ care: on ? (d.care!.filter((c) => c !== k)) : [...(d.care ?? []), k] })}>{n}</button>; })}</div></div>}
  </>;
}
