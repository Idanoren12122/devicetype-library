import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Apple, Barcode, BookOpen, Camera, Check, ChevronLeft, ChevronRight, Copy, Ellipsis, Pill, Plus, Star, Target, Trash2 } from 'lucide-react';
import { MEAL_SLOTS, type Meal, type MealItem, type WithId } from '../../../shared/model';
import { activeTarget, mealTotal, sum, sumMicros } from '../../../shared/engine/nutrition';
import { addDays, fromDate } from '../../../shared/engine/util';
import { macroMissing } from '../../../shared/food/calc';
import { useApp } from '../../lib/app';
import { all, byA, put, remove, withoutId } from '../../lib/db';
import { ago, fmtDate, getLang, num, t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { photoDrafts } from '../../lib/scan';
import { Forward, NumInput, Num, Section, Seg, Sheet, once, toast } from '../../ui/kit';
import { useToday } from '../../lib/hooks';
import { addWater, copyDay, logItems, markDay, previousMeal, removeMeals, saveRecipe, type Slot, slotNow, tick, today as now, undoLog } from './actions';
import { ItemSheet } from './ItemSheet';
import { NutrientSheet } from './Nutrients';
import { gram, ItemLine, Main, useHide } from './parts';
import { SupplementsSheet } from './Supplements';

const Bar = ({ v, of }: { v: number; of: number | null | undefined }) => (of ? <div className="bar" aria-hidden><i style={{ width: `${Math.min(100, (v / of) * 100)}%` }} /></div> : null);
/** Facts only: what is left, or by how much the day is above. No colours, no praise, no blame. */
const left = (v: number, of: number) => { const d = Math.round(of) - Math.round(v); return d === 0 ? t(`בדיוק ${num(of)}, היעד להיום`, `Exactly ${num(of)}, today’s target`) : d > 0 ? t(`נשארו ${num(d)} מתוך ${num(of)}`, `${num(d)} left of ${num(of)}`) : t(`${num(-d)} מעל היעד, ${num(of)}`, `${num(-d)} over the target of ${num(of)}`); };

export default function Day() {
  const { profile } = useApp(); const hide = useHide(); const [q, setQ] = useSearchParams(); const today = useToday(); const raw = q.get('d'); const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= addDays(today, 7) ? raw : today;
  const [edit, setEdit] = useState<{ meal: string; index: number; item: MealItem; slot: Slot } | null>(null); const [menu, setMenu] = useState<Slot | null>(null); const [values, setValues] = useState(false); const [pills, setPills] = useState(() => new URLSearchParams(location.search).get('sheet') === 'supplements'); const [water, setWater] = useState(false); const [ml, setMl] = useState<number | null>(300); const picker = useRef<HTMLInputElement>(null);
  const d = useLiveQuery(async () => {
    const [meals, waters, targets, mark, sup, took, scans, drafts, before] = await Promise.all([byA('meal', date), byA('water', date), all('nutritionTarget'), byA('diaryDay', date), all('supplement'), byA('supplementLog', date), byA('scan', date), photoDrafts(), byA('meal', addDays(date, -1))]);
    return { meals: meals.sort((a, b) => a.at - b.at), water: waters.sort((a, b) => a.at - b.at), targets, mark: mark[0] ?? null, sup: sup.filter((s) => s.active), took: new Set(took.map((x) => x.supplementId)), scans: scans.filter((s) => s.status === 'needs_review'), drafts, before: before.length };
  }, [date]);
  const title = date === today ? t('היום', 'Today') : date === addDays(today, -1) ? t('אתמול', 'Yesterday') : date === addDays(today, 1) ? t('מחר', 'Tomorrow') : fmtDate(date, { weekday: 'long' });
  useEffect(() => { document.title = `${t('תזונה', 'Food')} · ${'Form'}`; scrollTo(0, 0); }, []);
  const go = (x: string) => setQ(x === today ? {} : { d: x }, { replace: true }); const He = getLang() === 'he'; const Prev = He ? ChevronRight : ChevronLeft, Next = He ? ChevronLeft : ChevronRight;
  const head = <header><div className="n-date"><h1><button onClick={() => { const i = picker.current; if (!i) return; try { i.showPicker(); } catch { i.focus(); } }}><span>{title}</span> <span className="sub">{fmtDate(date, { day: 'numeric', month: 'long', ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}</span><span className="sr">, {t('בחירת תאריך', 'choose a date')}</span></button></h1><input ref={picker} type="date" className="n-picker" tabIndex={-1} aria-label={t('בחירת תאריך', 'Choose a date')} value={date} max={addDays(today, 7)} onChange={(e) => e.target.value && go(e.target.value)} /></div>
    <div className="row" style={{ gap: 0 }}><button className="icon-btn" aria-label={t('יום קודם', 'Previous day')} onClick={() => go(addDays(date, -1))}><Prev size={24} /></button><button className="icon-btn" aria-label={t('יום הבא', 'Next day')} disabled={date >= addDays(today, 7)} onClick={() => go(addDays(date, 1))}><Next size={24} /></button></div></header>;
  if (!d) return <main className="page" aria-busy="true">{head}</main>;

  const items = d.meals.flatMap((m) => m.items); const eaten = sum(items.map((i) => i.macros)); const fib = sumMicros(items).fiber; const target = activeTarget(d.targets, profile, today, date); const T = target?.macros; const ml_ = d.water.reduce((s, w) => s + w.ml, 0); const vague = (k: 'protein' | 'carbs' | 'fat') => items.some((i) => macroMissing(i, k));
  const where = `d=${date}`; const bySlot = (s: Slot) => d.meals.filter((m) => m.slot === s); const drink = async (n: number) => { const id = await addWater(date, n); toast(t(`נוספו ${num(n)} מ״ל`, `${num(n)} ml added`), () => remove('water', id)); };
  const main = slotNow();
  const big = (label: string, v: number, of: number | undefined, unit: string, partial: boolean) => <div className="n-big"><span className="sub">{label}</span><span className="n-huge"><Num>{partial && items.length ? '≥' : ''}{num(v)}</Num><small> {unit}</small></span>{of ? <><Bar v={v} of={of} /><span className="cap">{left(v, of)}</span></> : null}</div>;
  return <main className="page wide">{head}<div className="col">
    <section className="card n-hero" aria-label={t('סיכום היום', 'Day summary')}>
      <div className="n-top">{!hide && big(t('אנרגיה', 'Energy'), eaten.kcal, T?.kcal, t('קק״ל', 'kcal'), false)}{big(t('חלבון', 'Protein'), eaten.protein, T?.protein, t('ג׳', 'g'), vague('protein'))}</div>
      <div className="n-rest">
        {([[t('פחמימות', 'Carbs'), eaten.carbs, T?.carbs, vague('carbs')], [t('שומן', 'Fat'), eaten.fat, T?.fat, vague('fat')], [t('סיבים', 'Fibre'), fib.known ? fib.total : null, T?.fiber, fib.known > 0 && fib.known < fib.of]] as [string, number | null, number | null | undefined, boolean][]).map(([k, v, of, part]) => <div key={k}><span className="cap">{k}</span><span className="b"><bdi dir="ltr"><span className="num">{v === null ? '–' : `${part ? '≥' : ''}${num(v)}`}</span>{of ? <small> / {num(of)}</small> : null}</bdi>{!of && v !== null && <small> {t('ג׳', 'g')}</small>}</span>{of ? <Bar v={v ?? 0} of={of} /> : null}</div>)}
      </div>
      <div className="row between n-foot"><button className="link" onClick={() => setValues(true)}>{t('כל הערכים', 'All values')}</button>{!target && (profile?.bodyGoal !== 'track' ? <Link className="link" to="/nutrition/targets">{t('לקבוע יעד', 'Set a target')}</Link> : null)}</div>
    </section>

    <div className="n-actions"><Link className="btn primary" to={`/nutrition/add?${where}&slot=${main}`}><Plus size={20} />{t('הוספת אוכל', 'Add food')}</Link><Link className="btn n-round" to={`/nutrition/scan?${where}&slot=${main}`}><Camera size={21} aria-hidden /><span>{t('צילום', 'Photo')}</span></Link><Link className="btn n-round" to={`/nutrition/scan?${where}&slot=${main}&mode=barcode`}><Barcode size={21} aria-hidden /><span>{t('ברקוד', 'Barcode')}</span></Link></div>

    {(d.scans.length > 0 || d.drafts.length > 0) && <div className="list">
      {d.scans.map((s) => <Link key={s.id} to={`/nutrition/scan/${s.id}`}><Camera size={20} className="acc" aria-hidden /><span className="grow"><span className="b">{t('סריקה ממתינה לאישור', 'A scan is waiting for review')}</span><span className="cap" style={{ display: 'block' }}>{t('עוד לא נכנסה ליומן', 'Not in the diary yet')}</span></span><Forward /></Link>)}
      {d.drafts.map((x) => <Link key={x.id} to={`/nutrition/scan?draft=${x.id}&d=${x.date}&slot=${x.slot}${x.label ? '&mode=label' : ''}`}><Camera size={20} className="acc" aria-hidden /><span className="grow"><span className="b">{t('תמונה שמורה במכשיר', 'Photo kept on this device')}</span><span className="cap" style={{ display: 'block' }}>{fmtDate(x.date)} · {t('מחכה לניתוח', 'waiting to be analysed')}</span></span><Forward /></Link>)}
    </div>}

    </div><div className="col"><Section title={t('ארוחות', 'Meals')} action={!items.length && d.before > 0 ? <button className="link" onClick={() => void once(async () => { const ids = await copyDay(addDays(date, -1), date); toast(t('הארוחות מהיום הקודם הועתקו', 'Meals copied from the previous day'), () => removeMeals(ids)); })}><Copy size={16} />{t('כמו ביום הקודם', 'Same as the day before')}</button> : undefined}>
      <div className="n-meals">{MEAL_SLOTS.map((s) => { const l = bySlot(s); const total = sum(l.map(mealTotal)); return <div key={s} className="list n-meal"><div><h3 className="grow">{tl(SLOT[s])}</h3>{l.length > 0 && <Main m={total} className="sub" />}{l.length > 0 && <button className="icon-btn" aria-label={t(`אפשרויות: ${tl(SLOT[s])}`, `Options: ${tl(SLOT[s])}`)} onClick={() => setMenu(s)}><Ellipsis size={20} /></button>}<Link className="icon-btn acc" aria-label={t(`הוספה: ${tl(SLOT[s])}`, `Add to ${tl(SLOT[s])}`)} to={`/nutrition/add?${where}&slot=${s}`}><Plus size={22} /></Link></div>
        {l.flatMap((m) => m.items.map((i, index) => <button key={`${m.id}-${index}`} onClick={() => setEdit({ meal: m.id, index, item: i, slot: s })}><ItemLine i={i} /><Main m={i.macros} className="sub" /></button>))}</div>; })}</div>
    </Section>

    <Section title={t('מים', 'Water')}><div className="n-water"><div className="row between"><button className="n-huge" onClick={() => setWater(true)}><bdi dir="ltr"><span className="num">{num(ml_)}</span>{target && <small> / {num(target.waterMl)}</small>}</bdi><small> {t('מ״ל', 'ml')}</small><span className="sr">, {t('פירוט', 'details')}</span></button><div className="row"><button className="btn small" aria-label={t('הוספת 250 מ״ל', 'Add 250 ml')} onClick={() => void drink(250)}><Num>+250</Num></button><button className="btn small" aria-label={t('הוספת 500 מ״ל', 'Add 500 ml')} onClick={() => void drink(500)}><Num>+500</Num></button></div></div>{target && <Bar v={ml_} of={target.waterMl} />}</div></Section>

    {d.sup.length > 0 && <Section title={t('תוספים', 'Supplements')} action={<button className="link" onClick={() => setPills(true)}>{t('עריכה', 'Edit')}</button>}><div className="list">{d.sup.map((s) => { const on = d.took.has(s.id); return <button key={s.id} role="checkbox" aria-checked={on} onClick={() => void tick(s.id, date, !on)}><span className={`n-tick${on ? ' on' : ''}`} aria-hidden>{on && <Check size={16} />}</span><span className="grow">{s.name}{s.dose && <span className="cap"> · {s.dose}</span>}</span></button>; })}</div></Section>}

    {items.length > 0 && date <= today && <Section title={t('היומן של היום הזה', 'This day’s diary')}><Seg label={t('האם הכול תועד?', 'Is everything logged?')} value={d.mark ? (d.mark.complete ? 'full' : 'part') : null} onChange={(v) => void markDay(date, v === 'full')} options={[['full', t('תועד הכול', 'Everything logged')], ['part', t('תיעוד חלקי', 'Partly logged')]]} /><p className="cap" style={{ paddingInline: 4 }}>{t('רק ימים מלאים משמשים לבדיקת היעד. יום בלי סימון לא נחשב כאילו לא אכלת.', 'Only full days are used to check your target. An unmarked day is never read as not eating.')}</p></Section>}

    <div className="list"><Link to="/nutrition/recipes"><BookOpen size={20} aria-hidden /><span className="grow">{t('מתכונים וארוחות קבועות', 'Recipes and saved meals')}</span><Forward /></Link><Link to="/nutrition/foods"><Apple size={20} aria-hidden /><span className="grow">{t('המזונות שלי', 'My foods')}</span><Forward /></Link><Link to="/nutrition/targets"><Target size={20} aria-hidden /><span className="grow">{t('כמה לאכול ביום?', 'How much to eat a day?')}</span><Forward /></Link>{d.sup.length === 0 && <button onClick={() => setPills(true)}><Pill size={20} aria-hidden /><span className="grow">{t('מעקב תוספים', 'Track supplements')}</span><Forward /></button>}</div></div>

    <ItemSheet key={edit ? `${edit.meal}${edit.index}` : ''} edit={edit} onClose={() => setEdit(null)} />
    <NutrientSheet open={values} onClose={() => setValues(false)} items={items} title={t('כל הערכים', 'All values')} />
    <SupplementsSheet open={pills} onClose={() => setPills(false)} />
    <SlotSheet slot={menu} date={date} meals={menu ? bySlot(menu) : []} onClose={() => setMenu(null)} />
    <Sheet open={water} onClose={() => setWater(false)} title={t('מים', 'Water')}><div className="row"><NumInput className="input" aria-label={t('כמות במ״ל', 'Amount in ml')} value={ml} onChange={setMl} max={5000} /><button className="btn primary" disabled={!ml} onClick={() => { if (ml) void drink(ml); setWater(false); }}>{t('הוספה', 'Add')}</button></div>
      {d.water.length > 0 && <div className="list">{d.water.map((w) => <div key={w.id}><span className="grow num">{num(w.ml)} {t('מ״ל', 'ml')}</span><button className="icon-btn" aria-label={t(`מחיקת ${num(w.ml)} מ״ל`, `Delete ${num(w.ml)} ml`)} onClick={() => void remove('water', w.id).then(() => toast(t('נמחק', 'Deleted'), () => put('water', w.id, withoutId(w))))}><Trash2 size={18} /></button></div>)}</div>}</Sheet>
  </main>;
}

function SlotSheet({ slot, date, meals, onClose }: { slot: Slot | null; date: string; meals: WithId<Meal>[]; onClose: () => void }) {
  const [name, setName] = useState<string | null>(null); const items = meals.flatMap((m) => m.items); const prev = useLiveQuery(async () => (slot ? previousMeal(date, slot) : null), [slot, date]);
  if (!slot) return null; const close = () => { setName(null); onClose(); }; const total = sum(items.map((i) => i.macros)); const isToday = date === now();
  return <Sheet open onClose={close} title={tl(SLOT[slot])}>
    <p className="sub"><Main m={total} /> · {t('חלבון', 'protein')} <Num>{gram(total.protein)}</Num> · {t('פחמימות', 'carbs')} <Num>{gram(total.carbs)}</Num> · {t('שומן', 'fat')} <Num>{gram(total.fat)}</Num></p>
    {name === null ? <div className="list">
      <button onClick={() => setName('')}><Star size={20} aria-hidden /><span className="grow">{t('לשמור כארוחה קבועה', 'Save as a regular meal')}</span></button>
      {!isToday && <button onClick={() => void once(async () => { const id = await logItems(items.slice(0, 60), { date: now(), slot }); toast(t('הועתק להיום', 'Copied to today'), () => undoLog(id)); close(); })}><Copy size={20} aria-hidden /><span className="grow">{t('להעתיק להיום', 'Copy to today')}</span></button>}
      {prev && <button onClick={() => void once(async () => { const id = await logItems(prev.items, { date, slot }); toast(t('נוסף ליומן', 'Added'), () => undoLog(id)); close(); })}><Copy size={20} aria-hidden /><span className="grow">{t('להוסיף גם את הארוחה הקודמת', 'Add the previous one too')}<span className="cap trunc" style={{ display: 'block' }}>{ago(Math.round((fromDate(date) - fromDate(prev.date)) / 864e5))}: {prev.items.map((i) => i.name).join(', ')}</span></span></button>}
      <button className="bad" onClick={async () => { const undo = await removeMeals(meals.map((m) => m.id)); toast(t('הארוחה נמחקה', 'Meal deleted'), undo); close(); }}><Trash2 size={20} aria-hidden /><span className="grow">{t('מחיקת הארוחה', 'Delete this meal')}</span></button>
    </div> : <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; await saveRecipe({ name: name.trim(), kind: 'meal', portions: 1, yieldG: null, items: items.slice(0, 60), instructions: '', favorite: true }); toast(t('נשמר. מופיע במסך ההוספה', 'Saved. Find it when adding food')); close(); }}><input className="input" autoFocus maxLength={120} placeholder={t('שם, למשל: ארוחת הבוקר שלי', 'Name, e.g. my breakfast')} aria-label={t('שם הארוחה', 'Meal name')} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn primary block" disabled={!name.trim()}>{t('שמירה', 'Save')}</button></form>}
  </Sheet>;
}
