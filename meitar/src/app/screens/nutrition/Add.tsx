import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Barcode, Camera, Check, Copy, MessageSquareText, Plus, ScanText, Zap } from 'lucide-react';
import { MEAL_SLOTS, type MealItem, type Recipe, type WithId } from '../../../shared/model';
import { type FoodRef, recipeItem } from '../../../shared/food/calc';
import { normFood } from '../../../shared/food/text';
import { useAll } from '../../lib/app';
import { recentItems, recentMeals, refFromItem, refOf } from '../../lib/foods';
import { fmtDate, t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { Field, NumInput, Page, Section, Seg, Sheet, once, toast } from '../../ui/kit';
import { logItems, previousMeal, type Slot, slotNow, today as now, undoLog } from './actions';
import { FoodForm } from './FoodForm';
import { FoodRow, FoodSearch } from './FoodSearch';
import { FoodSheet } from './FoodSheet';
import { ItemLine, Main } from './parts';
import { TextEntry } from './TextEntry';
import { remember, useFoods } from './useFoods';

export const useWhere = () => { const [q] = useSearchParams(); const today = now(); const d = q.get('d'), s = q.get('slot'); return { q, date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today, slot: (MEAL_SLOTS as readonly string[]).includes(s ?? '') ? (s as Slot) : slotNow() }; };
const quickItem = (name: string, kcal: number | null, p: number | null, c: number | null, f: number | null): MealItem => ({ name, foodId: null, grams: null, macros: { kcal: kcal ?? 4 * (p ?? 0) + 4 * (c ?? 0) + 9 * (f ?? 0), protein: p ?? 0, carbs: c ?? 0, fat: f ?? 0, fiber: null }, source: 'quick', estimated: true, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 1, preparation: '' });

export default function Add() {
  const { date, slot } = useWhere(); const [params, setParams] = useSearchParams(); const nav = useNavigate(); const foods = useFoods(); const recipes = useAll('recipe'); const today = now();
  const [food, setFood] = useState<{ f: FoodRef; last: MealItem | null } | null>(null); const [form, setForm] = useState<string | null>(null); const [text, setText] = useState(false); const [quick, setQuick] = useState(false);
  const recent = useLiveQuery(() => recentMeals(today), [today]); const prev = useLiveQuery(() => previousMeal(date, slot), [date, slot]); const recents = useMemo(() => recentItems(recent ?? [], slot, 14), [recent, slot]); const last = useMemo(() => new Map(recentItems(recent ?? [], slot, 400).map((r) => [r.key, r.item])), [recent, slot]);
  const where = `d=${date}&slot=${slot}`; const day = date === today ? '' : ` · ${fmtDate(date)}`;
  const log = async (items: MealItem[], s: Slot = slot, name = items[0]!.name) => { const id = await logItems(items, { date, slot: s }); toast(t(`${name}: נוסף ל${tl(SLOT[s])}`, `${name}: added to ${tl(SLOT[s]).toLowerCase()}`), () => undoLog(id)); };
  // After “same as last time” the row turns into the way to correct it, so a second tap does not log the meal twice.
  const [again, setAgain] = useState<string | null>(null); const diary = `/nutrition${date === today ? '' : `?d=${date}`}`;
  const same = (l: MealItem[]) => void once(async () => { const id = await logItems(l, { date, slot }); setAgain(slot); toast(t(`הארוחה הקודמת: נוסף ל${tl(SLOT[slot])}`, `Previous meal: added to ${tl(SLOT[slot]).toLowerCase()}`), async () => { await undoLog(id); setAgain(null); }); });
  const open = (f: FoodRef) => setFood({ f, last: last.get(f.id) ?? null }); const meals = (recipes ?? []).filter((r) => r.favorite || r.kind === 'meal'); const favs = foods.foods.filter((f) => f.favorite);
  const recipeRow = (r: WithId<Recipe>) => <div key={r.id} className="n-line"><button onClick={() => nav(`/nutrition/recipes/${r.id}?${where}`)}><span className="grow"><span className="n-name trunc">{r.name}</span><span className="cap trunc" style={{ display: 'block' }}>{r.items.map((i) => i.name).join(', ')}</span></span><Main m={recipeItem(r, { portions: 1 }).macros} className="sub" /></button><button className="icon-btn acc" aria-label={t(`הוספת ${r.name}`, `Add ${r.name}`)} disabled={!r.items.length} onClick={() => void log(r.kind === 'meal' ? r.items : [recipeItem(r, { portions: 1 })], slot, r.name)}><Plus size={22} /></button></div>;
  const way = (icon: React.ReactNode, label: string, go: string | (() => void)) => (typeof go === 'string' ? <Link to={go}><i>{icon}</i>{label}</Link> : <button onClick={go}><i>{icon}</i>{label}</button>);
  const idle = <div className="stack" style={{ gap: 26 }}>
    <div className="n-ways">{way(<Camera size={22} />, t('צילום', 'Photo'), `/nutrition/scan?${where}`)}{way(<Barcode size={22} />, t('ברקוד', 'Barcode'), `/nutrition/scan?${where}&mode=barcode`)}{way(<ScanText size={22} />, t('תווית', 'Label'), `/nutrition/scan?${where}&mode=label`)}{way(<MessageSquareText size={22} />, t('טקסט', 'Text'), () => setText(true))}{way(<Zap size={22} />, t('ערכים', 'Values'), () => setQuick(true))}</div>
    {prev && <div className="list"><div className="n-line"><button onClick={() => (again === slot ? nav(diary) : same(prev.items))}>{again === slot ? <Check size={20} className="acc" aria-hidden /> : <Copy size={20} className="acc" aria-hidden />}<span className="grow"><span className="n-name">{again === slot ? t('נוסף. לשינוי כמויות ביומן', 'Added. Change amounts in the diary') : t(`כמו ב${fmtDate(prev.date, { weekday: 'long' })}`, `Same as ${fmtDate(prev.date, { weekday: 'long' })}`)}</span><span className="cap trunc" style={{ display: 'block' }}>{prev.items.map((i) => i.name).join(', ')}</span></span></button></div></div>}
    {meals.length > 0 && <Section title={t('ארוחות קבועות', 'Regular meals')}><div className="list">{meals.slice(0, 6).map(recipeRow)}</div></Section>}
    {favs.length > 0 && <Section title={t('מועדפים', 'Favourites')}><div className="list">{favs.slice(0, 12).map((f) => <FoodRow key={f.id} f={refOf(f)} onClick={() => open(refOf(f))} />)}</div></Section>}
    {recents.length > 0 && <Section title={t('אחרונים', 'Recent')}><div className="list">{recents.map(({ key, item }) => <div key={key} className="n-line"><button onClick={() => { const saved = recipes?.find((r) => r.id === item.foodId); if (saved) nav(`/nutrition/recipes/${saved.id}?${where}`); else { const f = refFromItem(item); if (f) setFood({ f: foods.table?.byId.get(f.id)?.ref ?? f, last: item }); else void log([item]); } }}><ItemLine i={{ ...item, fraction: 1 }} /><Main m={item.macros} className="sub" /></button><button className="icon-btn acc" aria-label={t(`הוספת ${item.name}`, `Add ${item.name}`)} onClick={() => void log([item])}><Plus size={22} /></button></div>)}</div></Section>}
    {recent && !recent.length && !favs.length && !meals.length && <p className="sub" style={{ textAlign: 'center' }}>{t('מה שמתועד יופיע כאן להוספה בלחיצה אחת.', 'What you log appears here, ready to add in one tap.')}</p>}
  </div>;
  return <Page title={`${tl(SLOT[slot])}${day}`} back={`/nutrition${date === today ? '' : `?d=${date}`}`}>
    <Seg label={t('ארוחה', 'Meal')} value={slot} onChange={(s) => { const p = new URLSearchParams(params); p.set('slot', s); setParams(p, { replace: true }); }} options={MEAL_SLOTS.map((s) => [s, tl(SLOT[s])])} />
    <FoodSearch foods={foods} initial={params.get('q') ?? ''} onPick={open} idle={idle} onCreate={(name) => setForm(name)} extra={(q) => { const n = normFood(q); const hits = (recipes ?? []).filter((r) => normFood(r.name).includes(n)).slice(0, 4); return hits.length ? <div className="list">{hits.map(recipeRow)}</div> : null; }} />
    <FoodSheet food={food?.f ?? null} last={food?.last} slot={slot} onClose={() => setFood(null)} onAdd={async (i, s) => { await remember(food!.f); await log([i], s); setFood(null); }} />
    <FoodForm open={form !== null} start={{ name: form ?? '' }} onClose={() => setForm(null)} onSaved={(f) => { setForm(null); setFood({ f, last: null }); }} />
    <TextEntry open={text} onClose={() => setText(false)} foods={foods} slot={slot} onAdd={async (items, s) => { await log(items, s, items.length === 1 ? items[0]!.name : t(`${items.length} פריטים`, `${items.length} items`)); setText(false); }} />
    <Quick open={quick} onClose={() => setQuick(false)} onAdd={async (i) => { await log([i]); setQuick(false); }} />
  </Page>;
}
function Quick({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (i: MealItem) => Promise<void> }) {
  const [name, setName] = useState(''); const [k, setK] = useState<number | null>(null); const [p, setP] = useState<number | null>(null); const [c, setC] = useState<number | null>(null); const [f, setF] = useState<number | null>(null); if (!open) return null;
  return <Sheet open onClose={onClose} title={t('להזין ערכים ידנית', 'Enter values by hand')}><form className="stack" onSubmit={(e) => { e.preventDefault(); if (!k && !p && !c && !f) return; void once(async () => { await onAdd(quickItem(name.trim() || t('הוספה מהירה', 'Quick add'), k, p, c, f)); setName(''); setK(null); setP(null); setC(null); setF(null); }); }}>
    <div className="n-two"><Field label={t('קלוריות', 'Calories')}><NumInput autoFocus value={k} onChange={setK} max={9999} /></Field><Field label={t('חלבון (ג׳)', 'Protein (g)')}><NumInput decimal value={p} onChange={setP} max={999} /></Field><Field label={t('פחמימות (ג׳)', 'Carbs (g)')}><NumInput decimal value={c} onChange={setC} max={999} /></Field><Field label={t('שומן (ג׳)', 'Fat (g)')}><NumInput decimal value={f} onChange={setF} max={999} /></Field></div>
    <Field label={t('שם (לא חובה)', 'Name (optional)')}><input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
    <p className="cap">{t('מה שלא ממולא נשאר לא ידוע, והסיכום היומי יסומן כחלקי.', 'Anything left empty stays unknown, and the day total is marked as partial.')}</p>
    <button className="btn primary block" disabled={!k && !p && !c && !f}>{t('הוספה ליומן', 'Add to diary')}</button></form></Sheet>;
}
