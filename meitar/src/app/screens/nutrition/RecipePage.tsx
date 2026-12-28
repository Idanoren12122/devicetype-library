import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Star, Trash2 } from 'lucide-react';
import { MEAL_SLOTS, type MealItem, type Recipe, type WithId } from '../../../shared/model';
import { editAmount, recipeItem, recipeTotals } from '../../../shared/food/calc';
import { get, patch, put, remove, withoutId } from '../../lib/db';
import { num, t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { Field, Num, NumInput, Page, Section, Seg, Sheet, Stepper, toast } from '../../ui/kit';
import { logItems, type Slot, undoLog } from './actions';
import { useWhere } from './Add';
import { amount, Est, ItemLine, MacroRow, Main, unitName } from './parts';
import { PickFood } from './Review';
import { useFoods } from './useFoods';

export default function RecipePage() { const { id } = useParams(); const row = useLiveQuery(async () => (await get('recipe', id!)) ?? null, [id]); return row === undefined ? <main className="page" aria-busy="true" /> : row === null ? <Navigate to="/nutrition/recipes" replace /> : <Body key={row.id} r={row} />; }
const prepName = (p: string) => (p === 'raw' ? t('נא', 'raw') : p === 'cooked' ? t('מבושל', 'cooked') : p);
function Body({ r }: { r: WithId<Recipe> }) {
  const nav = useNavigate(); const foods = useFoods(); const [name, setName] = useState(r.name); const [notes, setNotes] = useState(r.instructions); const [adding, setAdding] = useState(false); const [edit, setEdit] = useState<number | null>(null); const [log, setLog] = useState(false);
  const total = recipeTotals(r); const meal = r.kind === 'meal'; const item = edit === null ? null : r.items[edit] ?? null; const { id } = r; const set = (x: Partial<Recipe>) => patch('recipe', id, x);
  // Saved while typing, so leaving the page never loses a word.
  const unsaved = useRef<(() => void) | null>(null);
  useEffect(() => { const x: Partial<Recipe> = {}; if (name.trim() && name.trim() !== r.name) x.name = name.trim(); if (notes !== r.instructions) x.instructions = notes; if (!Object.keys(x).length) { unsaved.current = null; return; } const save = () => { unsaved.current = null; void patch('recipe', id, x); }; unsaved.current = save; const h = setTimeout(save, 250); return () => clearTimeout(h); }, [name, notes, id, r.name, r.instructions]);
  // Leaving right after the last letter must not lose it.
  useEffect(() => () => unsaved.current?.(), []);
  return <Page title={r.name} back action={<button className="icon-btn" aria-pressed={r.favorite} aria-label={t('מועדף', 'Favourite')} onClick={() => void set({ favorite: !r.favorite })}><Star size={22} className={r.favorite ? 'acc' : ''} fill={r.favorite ? 'currentColor' : 'none'} /></button>}>
    {r.items.length > 0 && <section className="stack"><span className="sub n-mid">{meal ? t('כל הארוחה', 'Whole meal') : t('מנה אחת', 'One serving')} {total.estimated && <Est />}</span><MacroRow m={total.perPortion} kcal />{total.per100 && <p className="cap n-mid">{t('ל-100 ג׳ מוכן', 'Per 100 g cooked')}: <Main m={total.per100} /></p>}<button className="btn primary block" onClick={() => setLog(true)}>{t('הוספה ליומן', 'Add to diary')}</button></section>}
    <Section title={t('מרכיבים', 'Ingredients')} action={total.weight > 0 ? <span className="cap">{t('סך הכול', 'Total')} <Num>{num(total.weight)}</Num> {t('ג׳', 'g')}</span> : undefined}><div className="list">{r.items.map((i, k) => <button key={k} onClick={() => setEdit(k)}><ItemLine i={i} />{i.preparation && <span className="tag">{prepName(i.preparation)}</span>}<Main m={i.macros} className="sub" /></button>)}<button className="acc" disabled={r.items.length >= 60} onClick={() => setAdding(true)}><Plus size={20} aria-hidden /><span className="grow b">{t('הוספת מרכיב', 'Add an ingredient')}</span></button></div>
      {!meal && r.items.length > 0 && <p className="cap" style={{ paddingInline: 4 }}>{t('לשקול כל מרכיב באותו מצב שנבחר: נא עם ערכי נא, מבושל עם ערכי מבושל.', 'Weigh each ingredient in the state you picked: raw with raw values, cooked with cooked values.')}</p>}</Section>
    {!meal && <Section title={t('הכמות המוכנה', 'What it makes')}><div className="n-two"><Field label={t('מנות', 'Servings')}><NumInput decimal min={0.25} max={100} value={r.portions} onChange={(v) => { if (v) void set({ portions: v }); }} /></Field><Field label={t('משקל אחרי בישול (ג׳)', 'Cooked weight (g)')}><NumInput min={1} max={50000} placeholder="–" value={r.yieldG} onChange={(v) => void set({ yieldG: v })} /></Field></div>{!r.yieldG && <p className="cap" style={{ paddingInline: 4 }}>{t('עם המשקל הסופי אפשר לתעד לפי גרמים.', 'With the final weight you can log by grams.')}</p>}</Section>}
    <Section title={t('פרטים', 'Details')}><div className="stack"><Field label={t('שם', 'Name')}><input maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label={t('הערות והכנה', 'Notes and method')}><textarea rows={3} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div></Section>
    <button className="link danger n-self" onClick={async () => { await remove('recipe', id); toast(t('נמחק. היומן לא השתנה', 'Deleted. The diary is unchanged'), () => put('recipe', id, withoutId(r) as Recipe)); nav('/nutrition/recipes', { replace: true }); }}><Trash2 size={17} />{t('מחיקה', 'Delete')}</button>
    <PickFood open={adding} foods={foods} title={t('הוספת מרכיב', 'Add an ingredient')} onClose={() => setAdding(false)} onAdd={(m) => { void set({ items: [...r.items, m] }); setAdding(false); }} />
    {item && <IngredientSheet key={edit} item={item} onClose={() => setEdit(null)} onSave={(m) => { const old = r.items; void set({ items: m ? old.map((x, k) => (k === edit ? m : x)) : old.filter((_, k) => k !== edit) }); if (!m) toast(t('המרכיב הוסר', 'Ingredient removed'), () => patch('recipe', id, { items: old })); setEdit(null); }} />}
    {log && <LogSheet r={r} onClose={() => setLog(false)} />}
  </Page>;
}
function IngredientSheet({ item, onClose, onSave }: { item: MealItem; onClose: () => void; onSave: (m: MealItem | null) => void }) {
  const [n, setN] = useState(item.grams); const next = n ? editAmount(item, { amount: n }) : item;
  return <Sheet open onClose={onClose} title={item.name}><MacroRow m={next.macros} kcal />{item.grams !== null && <><span className="cap">{t('כמות', 'Amount')} ({unitName(item.unit)})</span><Stepper decimal label={t('כמות', 'Amount')} value={n} step={10} max={10000} onChange={setN} /></>}<button className="btn primary block" disabled={item.grams !== null && !n} onClick={() => onSave(next)}>{t('שמירה', 'Save')}</button><button className="link danger n-self" onClick={() => onSave(null)}><Trash2 size={17} />{t('הסרה', 'Remove')}</button></Sheet>;
}
function LogSheet({ r, onClose }: { r: WithId<Recipe>; onClose: () => void }) {
  const { date, slot: from } = useWhere(); const nav = useNavigate(); const [slot, setSlot] = useState<Slot>(from); const [by, setBy] = useState<'portions' | 'grams'>('portions'); const [n, setN] = useState<number | null>(1); const [g, setG] = useState<number | null>(r.yieldG ? Math.round(r.yieldG / r.portions) : null); const [busy, setBusy] = useState(false);
  const meal = r.kind === 'meal'; const item = recipeItem(r, by === 'grams' && g ? { grams: g } : { portions: n ?? 0 }); const ok = by === 'grams' ? !!g : !!n;
  return <Sheet open onClose={onClose} title={r.name}><MacroRow m={item.macros} kcal />
    {!meal && r.yieldG && <Seg label={t('לפי מה', 'Log by')} value={by} onChange={setBy} options={[['portions', t('מנות', 'Servings')], ['grams', t('גרמים', 'Grams')]]} />}
    {by === 'grams' ? <Stepper label={t('משקל שנאכל', 'Weight eaten')} value={g} step={10} max={10000} onChange={setG} /> : <Stepper decimal label={meal ? t('כמה מהארוחה', 'How much of the meal') : t('מנות', 'Servings')} value={n} step={0.5} max={50} onChange={setN} />}
    <p className="cap n-mid">{by === 'grams' ? unitName('g') : `${meal ? t('פעמים הארוחה', 'times the meal') : t('מנות', 'servings')}${item.grams !== null ? ` · ${amount(item.grams, 'g')}` : ''}`}</p>
    <Seg label={t('ארוחה', 'Meal')} value={slot} onChange={setSlot} options={MEAL_SLOTS.map((s) => [s, tl(SLOT[s])])} />
    <button className="btn primary block" disabled={!ok || busy} onClick={async () => { setBusy(true); const items = !meal ? [item] : n === 1 ? r.items : r.items.map((i) => editAmount(i, { factor: n! })); const id = await logItems(items, { date, slot }); toast(t(`${r.name}: נוסף ל${tl(SLOT[slot])}`, `${r.name}: added to ${tl(SLOT[slot]).toLowerCase()}`), () => undoLog(id)); nav(`/nutrition?d=${date}`, { replace: true }); }}>{t('הוספה ליומן', 'Add to diary')}</button></Sheet>;
}
