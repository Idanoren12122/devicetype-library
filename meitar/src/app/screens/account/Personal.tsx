import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { AREAS, EQUIPMENT, GOALS, type Goal, type Gym, MUSCLES, type Muscle, type Principles, type Profile, type WithId } from '../../../shared/model';
import { prescribe } from '../../../shared/engine/defaults';
import { METHODS, PRIORITY } from '../../../shared/content/templates';
import { toDate } from '../../../shared/engine/util';
import { useAll, useApp } from '../../lib/app';
import { put, remove, withoutId } from '../../lib/db';
import { t, tl } from '../../lib/i18n';
import { ACT, AREA, BODYGOAL, DAYS, DIET, EQUIP, EXP, GOAL, MUSCLE } from '../../lib/names';
import { uid } from '../../lib/training';
import { Chip, Field, NumInput, Page, Section, Seg, Sheet, Stepper, toast } from '../../ui/kit';
import { iso } from '../../ui/bidi';
import { ExercisePicker } from '../ExercisePicker';
import { useProfileChange } from './useProfileChange';

export type PersonalScreen = 'profile' | 'goals' | 'schedule' | 'equipment' | 'limitations' | 'exercises' | 'principles';
export default function Personal({ screen }: { screen: PersonalScreen }) {
  const { profile } = useApp(); if (!profile) return null; const p = profile;
  switch (screen) { case 'profile': return <Details p={p} />; case 'goals': return <Goals p={p} />; case 'schedule': return <Schedule p={p} />; case 'equipment': return <Gear p={p} />; case 'limitations': return <Limits p={p} />; case 'exercises': return <Likes p={p} />; case 'principles': return <Rules p={p} />; }
}
type P = { p: WithId<Profile> };
const tog = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const SaveBar = ({ show, onSave, onReset }: { show: boolean; onSave: () => void; onReset: () => void }) => show ? <div className="savebar"><div className="row"><button className="btn primary grow" onClick={onSave}>{t('שמירה', 'Save')}</button><button className="btn" onClick={onReset}>{t('ביטול', 'Cancel')}</button></div></div> : null;
const Hint = ({ children }: { children: ReactNode }) => <p className="cap hint">{children}</p>;

function Details({ p }: P) {
  const { setProfile } = useApp(); const [name, setName] = useState(p.name); const { apply, sheet } = useProfileChange();
  return <Page title={t('פרטים אישיים', 'Personal details')} back="/settings">
    <div className="stack"><Field label={t('איך לקרוא לך?', 'Your name')}><input value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== p.name && void setProfile({ name: name.trim() })} /></Field>
      <div className="pair"><Field label={t('תאריך לידה', 'Date of birth')}><input type="date" value={p.birthDate ?? ''} max={toDate(Date.now())} min="1900-01-01" onChange={(e) => { if (!e.target.value || e.target.validity.valid) void setProfile({ birthDate: e.target.value || null }); }} /></Field>
        <Field label={t('גובה בס״מ', 'Height in cm')}><NumInput decimal value={p.heightCm} min={80} max={250} onChange={(v) => void setProfile({ heightCm: v })} /></Field></div></div>
    <Section title={t('מין', 'Sex')}><Seg label={t('מין', 'Sex')} value={p.sex} onChange={(v) => void setProfile({ sex: v })} options={[['female', t('נקבה', 'Female')], ['male', t('זכר', 'Male')], ['unspecified', t('לא לציין', 'Not stated')]]} /><Hint>{t('נוסחת הקלוריות משתמשת בנתון הזה. בלעדיו אפשר עדיין לתעד הכול, בלי יעד מחושב.', 'The calorie formula needs it. Without it you can still log everything, just without a calculated target.')}</Hint></Section>
    <Section title={t('תנועה ביום רגיל, בלי אימונים', 'A normal day, not counting workouts')}><div className="pick">{(Object.keys(ACT) as Profile['activity'][]).map((a) => <button key={a} aria-pressed={p.activity === a} onClick={() => void setProfile({ activity: a })}>{tl(ACT[a])}{p.activity === a && <Check size={18} className="acc" aria-hidden />}</button>)}</div></Section>
    <Section title={t('העדפות אכילה', 'Eating preferences')}><div className="chips">{(Object.keys(DIET) as Profile['diet'][number][]).map((d) => <Chip key={d} on={p.diet.includes(d)} onClick={() => void setProfile({ diet: tog(p.diet, d) })}>{tl(DIET[d])}</Chip>)}</div></Section>
    <Section title={t('מטרת התזונה', 'Nutrition goal')}><Seg label={t('מטרת התזונה', 'Nutrition goal')} value={p.bodyGoal} onChange={(v) => void apply({ bodyGoal: v }, 'none', '')} options={(Object.keys(BODYGOAL) as Profile['bodyGoal'][]).map((b) => [b, tl(BODYGOAL[b])])} /><Hint>{t('נפרדת ממטרת האימון. היעד היומי עצמו לא משתנה עד שבוחרים חדש במסך התזונה.', 'Separate from the training goal. Your daily target stays as is until you pick a new one under Food.')}</Hint></Section>{sheet}
  </Page>;
}

function Goals({ p }: P) {
  const { ex } = useApp(); const init = { goals: p.goals, muscleGoals: p.muscleGoals, exerciseGoals: p.exerciseGoals, priorityMuscles: p.priorityMuscles }; const [d, setD] = useState(init); const { apply, sheet } = useProfileChange();
  const [addM, setAddM] = useState(false); const [addE, setAddE] = useState(false); const key = JSON.stringify(init); useEffect(() => setD(JSON.parse(key) as typeof init), [key]);
  const pickGoal = (label: string, value: Goal, on: (g: Goal | null) => void) => <select aria-label={label} value={value} onChange={(e) => on((e.target.value || null) as Goal | null)}>{GOALS.map((g) => <option key={g} value={g}>{tl(GOAL[g])}</option>)}<option value="">{t('להסיר', 'Remove')}</option></select>;
  const without = <T extends object>(o: T, k: string) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k)) as T;
  return <Page title={t('מטרות', 'Goals')} back="/settings">
    <Section><p className="sub hint">{t('הראשונה שנבחרה היא העיקרית, והיא קובעת סטים, חזרות ומנוחות.', 'The first one you pick is the main goal. It sets reps, sets and rest.')}</p><div className="pick">{GOALS.map((g) => { const n = d.goals.indexOf(g); return <button key={g} aria-pressed={n >= 0} onClick={() => setD({ ...d, goals: tog(d.goals, g) })}>{tl(GOAL[g])}{n >= 0 && <span className="rank">{n + 1}</span>}</button>; })}</div></Section>
    <Section title={t('שרירים בעדיפות', 'Priority muscles')}><div className="chips">{PRIORITY.map((m) => <Chip key={m} on={d.priorityMuscles.includes(m)} onClick={() => setD({ ...d, priorityMuscles: tog(d.priorityMuscles, m) })}>{tl(MUSCLE[m])}</Chip>)}</div><Hint>{t('בתוכניות חדשות הם יופיעו מוקדם יותר ויישמרו גם כשהזמן קצר.', 'New programs place them earlier and keep them when time is short.')}</Hint></Section>
    <Section title={t('מטרה אחרת לשריר או לתרגיל', 'A different goal for one muscle or exercise')}><div className="list">
      {Object.entries(d.muscleGoals).map(([m, g]) => g?.[0] && <div key={m}><span className="grow">{tl(MUSCLE[m as Muscle])}</span>{pickGoal(tl(MUSCLE[m as Muscle]), g[0], (v) => setD({ ...d, muscleGoals: v ? { ...d.muscleGoals, [m]: [v] } : without(d.muscleGoals, m) }))}</div>)}
      {Object.entries(d.exerciseGoals).map(([id, g]) => { const n = ex(id) ? tl(ex(id)!.name) : t('תרגיל שנמחק', 'Deleted exercise'); return <div key={id}><span className="grow">{n}</span>{pickGoal(n, g, (v) => setD({ ...d, exerciseGoals: v ? { ...d.exerciseGoals, [id]: v } : without(d.exerciseGoals, id) }))}</div>; })}
      <button onClick={() => setAddM(true)}><Plus size={18} className="acc" aria-hidden /><span className="acc b">{t('לשריר', 'For a muscle')}</span></button><button onClick={() => setAddE(true)}><Plus size={18} className="acc" aria-hidden /><span className="acc b">{t('לתרגיל', 'For an exercise')}</span></button></div></Section>
    <SaveBar show={!same(d, init) && d.goals.length > 0} onReset={() => setD(init)} onSave={() => void apply(d, 'prescription', t('שינוי מטרה', 'Goal change'))} />
    {d.goals.length === 0 && <p className="cap warn center" role="status">{t('צריך לפחות מטרה אחת', 'Pick at least one goal')}</p>}
    <Sheet open={addM} onClose={() => setAddM(false)} title={t('לאיזה שריר?', 'Which muscle?')}><div className="chips">{MUSCLES.filter((m) => !d.muscleGoals[m]).map((m) => <Chip key={m} on={false} onClick={() => { setD({ ...d, muscleGoals: { ...d.muscleGoals, [m]: [d.goals[0] === 'strength' ? 'hypertrophy' : 'strength'] } }); setAddM(false); }}>{tl(MUSCLE[m])}</Chip>)}</div></Sheet>
    <ExercisePicker open={addE} onClose={() => setAddE(false)} onPick={(e) => { setD({ ...d, exerciseGoals: { ...d.exerciseGoals, [e.id]: d.exerciseGoals[e.id] ?? (d.goals[0] === 'strength' ? 'hypertrophy' : 'strength') } }); setAddE(false); }} />{sheet}
  </Page>;
}

function Schedule({ p }: P) {
  const { setProfile } = useApp(); const init = { experience: p.experience, daysPerWeek: p.daysPerWeek, sessionMinutes: p.sessionMinutes }; const [d, setD] = useState(init); const { apply, sheet } = useProfileChange(); const key = JSON.stringify(init); useEffect(() => setD(JSON.parse(key) as typeof init), [key]);
  return <Page title={t('ניסיון ולוח זמנים', 'Experience and schedule')} back="/settings">
    <Section title={t('ניסיון באימוני כוח', 'Lifting experience')}><Seg label={t('ניסיון', 'Experience')} value={d.experience} onChange={(v) => setD({ ...d, experience: v })} options={(['beginner', 'intermediate', 'advanced'] as const).map((e) => [e, tl(EXP[e])])} /></Section>
    <div className="pair"><Section title={t('אימונים בשבוע', 'Workouts a week')}><Stepper label={t('אימונים בשבוע', 'Workouts a week')} value={d.daysPerWeek} step={1} min={1} max={7} onChange={(v) => v && setD({ ...d, daysPerWeek: v })} /></Section>
      <Section title={t('דקות לאימון', 'Minutes per workout')}><Stepper label={t('דקות לאימון', 'Minutes per workout')} value={d.sessionMinutes} step={5} min={15} max={240} onChange={(v) => v && setD({ ...d, sessionMinutes: v })} /></Section></div>
    <Section title={t('ימים שנוחים לך', 'Days that suit you')}><div className="chips days">{DAYS.map((n, i) => <Chip key={i} on={p.preferredDays.includes(i)} onClick={() => void setProfile({ preferredDays: tog(p.preferredDays, i).sort() })}>{tl(n)}</Chip>)}</div><Hint>{t('לתזכורות בלבד. אימון שהוחמץ פשוט מחכה כאימון הבא.', 'Used for reminders only. A missed workout simply waits as the next one.')}</Hint></Section>
    <SaveBar show={!same(d, init)} onReset={() => setD(init)} onSave={() => void apply(d, d.daysPerWeek !== p.daysPerWeek || d.sessionMinutes !== p.sessionMinutes ? 'schedule' : 'prescription', t('שינוי ניסיון', 'Experience change'))} />{sheet}
  </Page>;
}

function Gear({ p }: P) {
  const gyms = useAll('gym') ?? []; const [eq, setEq] = useState(p.equipment); const { apply, sheet } = useProfileChange(); const key = JSON.stringify(p.equipment); useEffect(() => setEq(JSON.parse(key) as Profile['equipment']), [key]);
  const [edit, setEdit] = useState<{ id: string | null; name: string } | null>(null);
  const saveGym = async () => { if (!edit?.name.trim()) return; const id = edit.id ?? uid(); const old = gyms.find((g) => g.id === edit.id); await put('gym', id, { name: edit.name.trim(), equipment: old?.equipment ?? p.equipment } satisfies Gym); setEdit(null); if (!edit.id && !p.gymId) await apply({ gymId: id }, 'none', ''); };
  const choose = (g: WithId<Gym>) => { if (g.id !== p.gymId) void apply({ gymId: g.id, equipment: g.equipment.length ? g.equipment : p.equipment }, 'fit', t(`מעבר ל${g.name}`, `Moved to ${g.name}`)); };
  return <Page title={t('ציוד וחדרי כושר', 'Equipment and gyms')} back="/settings">
    <Section title={t('איפה מתאמנים עכשיו', 'Where you train now')}><div className="list">{gyms.map((g) => <div key={g.id} style={{ paddingInlineEnd: 6 }}><button className="grow row" style={{ minHeight: 44 }} aria-pressed={g.id === p.gymId} onClick={() => choose(g)}><span className="grow">{g.name}</span>{g.id === p.gymId && <Check size={20} className="acc" aria-label={t('נבחר', 'Selected')} />}</button><button className="link" style={{ paddingInline: 10 }} onClick={() => setEdit({ id: g.id, name: g.name })}>{t('עריכה', 'Edit')}</button></div>)}<button onClick={() => setEdit({ id: null, name: '' })}><Plus size={18} className="acc" aria-hidden /><span className="acc b">{t('הוספת חדר כושר', 'Add a gym')}</span></button></div><Hint>{t('לכל חדר כושר ציוד ומכונות משלו, ומשקלים ממכונות שונות לא מושווים.', 'Each gym keeps its own equipment and machines, and loads from different machines aren’t compared.')}</Hint></Section>
    <Section title={t('ציוד זמין', 'Available equipment')}><div className="chips">{EQUIPMENT.map((e) => <Chip key={e} on={eq.includes(e)} onClick={() => setEq(tog(eq, e))}>{tl(EQUIP[e])}</Chip>)}</div></Section>
    <SaveBar show={!same([...eq].sort(), [...p.equipment].sort()) && eq.length > 0} onReset={() => setEq(p.equipment)} onSave={() => { const g = gyms.find((x) => x.id === p.gymId); if (g) void put('gym', g.id, { ...(withoutId(g) as Gym), equipment: eq }); void apply({ equipment: eq }, 'fit', t('שינוי ציוד', 'Equipment change')); }} />{sheet}
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('עריכת חדר כושר', 'Edit gym') : t('חדר כושר חדש', 'New gym')}>{edit && <><Field label={t('שם', 'Name')}><input value={edit.name} maxLength={80} autoFocus onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field><button className="btn primary block" disabled={!edit.name.trim()} onClick={() => void saveGym()}>{t('שמירה', 'Save')}</button>{edit.id && <button className="btn danger block" onClick={async () => { const g = gyms.find((x) => x.id === edit.id); setEdit(null); if (!g) return; const cur = p.gymId === g.id; await remove('gym', g.id); if (cur) await apply({ gymId: null }, 'none', ''); toast(t('חדר הכושר נמחק', 'Gym deleted'), async () => { await put('gym', g.id, withoutId(g) as Gym); if (cur) await put('profile', 'profile', withoutId(p) as Profile); }); }}>{t('מחיקה', 'Delete')}</button>}</>}</Sheet>
  </Page>;
}

type Limit = Profile['limitations'][number]; const KIND = { range: { he: 'טווח מוגבל', en: 'Limited range' }, pain: { he: 'כאב', en: 'Pain' } }; const SEV = { mild: { he: 'קל', en: 'Mild' }, significant: { he: 'משמעותי', en: 'Significant' } };
function Limits({ p }: P) {
  const { apply, sheet } = useProfileChange(); const [edit, setEdit] = useState<{ i: number | null; v: Limit } | null>(null); const why = t('שינוי מגבלה', 'Limitation change');
  const save = () => { if (!edit) return; const l = [...p.limitations]; if (edit.i === null) l.push(edit.v); else l[edit.i] = edit.v; setEdit(null); void apply({ limitations: l }, 'fit', why); };
  return <Page title={t('מגבלות', 'Limitations')} back="/settings"><p className="sub hint">{t('תרגילים שמעמיסים על אזור עם מגבלה משמעותית לא ייבחרו עבורך. זו לא אבחנה: עם כאב שנמשך כדאי לפנות לאיש מקצוע.', 'Exercises that load an area with a significant limitation won’t be picked for you. This isn’t a diagnosis: see a professional about lasting pain.')}</p>
    <div className="list">{p.limitations.map((l, i) => <button key={i} onClick={() => setEdit({ i, v: l })}><span className="grow"><span className="b">{tl(AREA[l.area])}</span><span className="cap" style={{ display: 'block' }}>{tl(KIND[l.kind])}, {tl(SEV[l.severity])}{l.note && ` · ${l.note}`}</span></span><span className="acc b">{t('עריכה', 'Edit')}</span></button>)}<button onClick={() => setEdit({ i: null, v: { area: 'knee', kind: 'range', severity: 'mild', note: '' } })}><Plus size={18} className="acc" aria-hidden /><span className="acc b">{t('הוספת מגבלה', 'Add a limitation')}</span></button></div>{sheet}
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.i === null ? t('מגבלה חדשה', 'New limitation') : t('עריכת מגבלה', 'Edit limitation')}>{edit && <><div className="chips">{AREAS.map((a) => <Chip key={a} on={edit.v.area === a} onClick={() => setEdit({ ...edit, v: { ...edit.v, area: a } })}>{tl(AREA[a])}</Chip>)}</div><Seg label={t('סוג', 'Kind')} value={edit.v.kind} onChange={(kind) => setEdit({ ...edit, v: { ...edit.v, kind } })} options={[['range', tl(KIND.range)], ['pain', tl(KIND.pain)]]} /><Seg label={t('חומרה', 'Severity')} value={edit.v.severity} onChange={(severity) => setEdit({ ...edit, v: { ...edit.v, severity } })} options={[['mild', tl(SEV.mild)], ['significant', tl(SEV.significant)]]} /><Field label={t('הערה, לא חובה', 'Note, optional')}><input value={edit.v.note} maxLength={500} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, note: e.target.value } })} /></Field><button className="btn primary block" onClick={save}>{t('שמירה', 'Save')}</button>{edit.i !== null && <button className="btn danger block" onClick={() => { const l = p.limitations.filter((_, i) => i !== edit.i); setEdit(null); void apply({ limitations: l }, 'none', why); }}>{t('הסרה', 'Remove')}</button>}</>}</Sheet>
  </Page>;
}

function Likes({ p }: P) {
  const { ex, setProfile } = useApp(); const { apply, sheet } = useProfileChange(); const [add, setAdd] = useState<'favorites' | 'dislikes' | null>(null);
  const block = (k: 'favorites' | 'dislikes', title: string, hint: string) => <Section title={title}><div className="list">{p[k].map((id) => { const n = ex(id) ? tl(ex(id)!.name) : t('תרגיל שנמחק', 'Deleted exercise'); return <div key={id} style={{ paddingInlineEnd: 6 }}><span className="grow">{n}</span><button className="icon-btn" aria-label={t(`הסרת ${n}`, `Remove ${n}`)} onClick={() => void setProfile({ [k]: p[k].filter((x) => x !== id) })}><Trash2 size={18} /></button></div>; })}<button onClick={() => setAdd(k)}><Plus size={18} className="acc" aria-hidden /><span className="acc b">{t('הוספת תרגיל', 'Add an exercise')}</span></button></div><Hint>{hint}</Hint></Section>;
  return <Page title={t('תרגילים אהובים ולא רצויים', 'Favourites and dislikes')} back="/settings">{block('favorites', t('אהובים', 'Favourites'), t('מקבלים עדיפות כשנבנית תוכנית.', 'Preferred when a program is built.'))}{block('dislikes', t('לא רצויים', 'Dislikes'), t('לא יוצעו ולא ישובצו.', 'Never suggested or scheduled.'))}{sheet}
    <ExercisePicker open={!!add} onClose={() => setAdd(null)} onPick={(e) => { const k = add!; const other = k === 'favorites' ? 'dislikes' : 'favorites'; setAdd(null); if (!p[k].includes(e.id)) void apply({ [k]: [...p[k], e.id], [other]: p[other].filter((x) => x !== e.id) }, k === 'dislikes' ? 'fit' : 'none', t('תרגיל לא רצוי', 'Disliked exercise')); }} /></Page>;
}

/* ------------------------------------------------------------- principles */
const FALLBACK = { minHoursBetweenDirect: 48, compoundFirst: true, scheduledDeload: false };
/** Shared by personal settings and the administrator's defaults. `base` is what applies when a rule isn't set. */
export function PrinciplesEditor({ value: v, base, onChange, unset }: { value: Partial<Principles>; base: Principles; onChange: (v: Partial<Principles>) => void; unset: string }) {
  const set = (c: Partial<Principles>) => onChange({ ...v, ...c }); const drop = (...k: (keyof Principles)[]) => onChange(Object.fromEntries(Object.entries(v).filter(([x]) => !k.includes(x as keyof Principles)))); const e = { ...base, ...v };
  const head = (title: string, text: string, ...k: (keyof Principles)[]) => { const own = k.some((x) => v[x] !== undefined); return <div className="row between" style={{ alignItems: 'flex-start' }}><span className="grow"><span className="b">{title}</span><span className="cap" style={{ display: 'block' }}>{iso(text)}</span></span>{own ? <button className="link" style={{ marginBlock: -10 }} onClick={() => drop(...k)}><RotateCcw size={16} aria-hidden />{t('איפוס', 'Reset')}</button> : <span className="tag">{unset}</span>}</div>; };
  const yes = (k: 'compoundFirst' | 'scheduledDeload', title: string, text: string) => <div className="tall">{head(title, text, k)}<Seg label={title} value={e[k] ? 1 : 0} onChange={(x) => set({ [k]: !!x })} options={[[1, t('כן', 'Yes')], [0, t('לא', 'No')]]} /></div>;
  return <div className="list">
    <div className="tall">{head(t('סטי עבודה לתרגיל', 'Work sets per exercise'), t('בלי חימום. יותר סטים בונים יותר שריר עד גבול מסוים, ודורשים יותר זמן והתאוששות.', 'Warm-ups not counted. More sets build more muscle up to a point, and cost time and recovery.'), 'workSets')}<Stepper small label={t('סטי עבודה', 'Work sets')} value={e.workSets} step={1} min={1} max={10} onChange={(x) => x && set({ workSets: x })} /></div>
    <div className="tall">{head(t('טווח חזרות', 'Rep range'), t('בשני סטים של 4–6 מספיקות 6 חזרות נקיות בשניהם. בשאר התוכניות עוברים את הגבול העליון.', 'For 2 × 4–6, reach 6 clean reps in both sets. Otherwise exceed the upper limit in every set.'), 'repMin', 'repMax')}<div className="row"><span className="grow"><Stepper small label={t('מינימום חזרות', 'Minimum reps')} value={e.repMin} step={1} min={1} max={50} onChange={(x) => x && set({ repMin: x, repMax: Math.max(x, e.repMax) })} /></span><span aria-hidden>–</span><span className="grow"><Stepper small label={t('מקסימום חזרות', 'Maximum reps')} value={e.repMax} step={1} min={1} max={50} onChange={(x) => x && set({ repMax: x, repMin: Math.min(x, e.repMin) })} /></span></div></div>
    <div className="tall">{head(t('כמה חזרות לשמור ברזרבה', 'Reps left in reserve'), t('0 הוא כשל טכני: עוצרים כשהחזרה הבאה כבר לא תהיה נקייה. למתחילים עדיף 2\u2060–\u20603.', '0 is technical failure: stop when the next rep wouldn’t be clean. 2–3 suits beginners.'), 'rir')}<Seg label={t('חזרות ברזרבה', 'Reps in reserve')} value={Math.round(e.rir)} onChange={(x) => set({ rir: x })} options={[0, 1, 2, 3, 4].map((n) => [n, String(n)])} /></div>
    <div className="tall">{head(t('שעות בין אימונים לאותו שריר', 'Hours between direct sessions'), t('נספרת עבודה ישירה בלבד. עבודה עקיפה מוצגת בנפרד ולא מאפסת את השעון.', 'Direct work only. Indirect work is shown separately and doesn’t reset the clock.'), 'minHoursBetweenDirect')}<Stepper small label={t('שעות', 'Hours')} value={e.minHoursBetweenDirect} step={12} min={0} max={168} onChange={(x) => x !== null && set({ minHoursBetweenDirect: x })} /></div>
    {yes('compoundFirst', t('תרגילים מורכבים לפני בידוד', 'Compounds before isolation'), t('הכוח נשמר לתרגילים הגדולים. משפיע על תוכניות חדשות.', 'Keeps your strength for the big lifts. Affects new programs.'))}
    {yes('scheduledDeload', t('שבוע קל קבוע מראש', 'Scheduled light week'), t('בלי זה, הפחתת עומס תוצע רק כשהנתונים מצביעים על עייפות.', 'Without it, a lighter week is suggested only when your data points to fatigue.'))}
  </div>;
}
const clean = (v: Partial<Principles>) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort()) as Partial<Principles>;
function Rules({ p }: P) {
  const { catalog } = useApp(); const [v, setV] = useState(p.principles); const { apply, sheet } = useProfileChange(); const key = JSON.stringify(clean(p.principles)); useEffect(() => setV(JSON.parse(key) as Partial<Principles>), [key]);
  const rx = prescribe({ ...p, principles: {} }, { primary: ['quads'], compound: true }, '', catalog?.principles); const base: Principles = { ...FALLBACK, ...catalog?.principles, workSets: rx.sets, repMin: rx.repMin, repMax: rx.repMax, rir: rx.rir };
  const method = METHODS.find((m) => same(clean(m.principles), clean(v)));
  return <Page title={t('עקרונות האימון', 'Training principles')} back="/settings"><p className="sub hint">{t('כל עוד לא שינית, הערכים נקבעים לפי המטרה והניסיון.', 'Anything you haven’t changed follows your goal and experience.')} <Link className="txt" to="/science">{t('על מה זה מבוסס', 'What this is based on')}</Link></p>
    <Section title={t('להתחיל משיטה מוכנה', 'Start from a method')}><div className="pick">{METHODS.map((m) => <button key={m.id} aria-pressed={method?.id === m.id} onClick={() => setV(m.principles)}><span><span style={{ display: 'block' }}>{tl(m.name)}</span><span className="cap">{iso(tl(m.text))}</span>{method?.id === m.id && m.caution && <span className="cap warn" style={{ display: 'block' }}>{tl(m.caution)}</span>}</span>{method?.id === m.id && <Check size={18} className="acc" aria-hidden />}</button>)}</div></Section>
    <Section title={t('כל כלל בנפרד', 'Rule by rule')}><PrinciplesEditor value={v} base={base} onChange={setV} unset={t('לפי המטרה', 'By goal')} /></Section>
    <SaveBar show={!same(clean(v), clean(p.principles))} onReset={() => setV(p.principles)} onSave={() => void apply({ principles: clean(v) }, 'prescription', t('שינוי עקרונות', 'Principles change'))} />{sheet}
  </Page>;
}
