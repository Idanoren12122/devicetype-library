import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { MealItem } from '../../../shared/model';
import { type FoodRef, SPOON_OIL_G } from '../../../shared/food/calc';
import { active, addExtra, applyShares, change, type Draft, draftItem, type DraftItem, type Habit, hiddenFat, itemMacros, setAmount, setFood, setPreparation } from '../../../shared/food/scan';
import { matchFood } from '../../../shared/food/match';
import { normFood, prepOf } from '../../../shared/food/text';
import { complete } from '../../lib/foods';
import { num, t } from '../../lib/i18n';
import { uid } from '../../lib/training';
import { Chip, Num, Seg, Sheet, Stepper, toast } from '../../ui/kit';
import { FoodRow, FoodSearch } from './FoodSearch';
import { FoodSheet } from './FoodSheet';
import { amount, between, Est, FRACTIONS, FROM, gram, MacroRow, SOURCE, unitName, useHide } from './parts';
import type { Foods } from './useFoods';

const PREPS = (): [string, string][] => [['boiled', t('מבושל', 'Boiled')], ['grilled', t('צלוי / גריל', 'Grilled')], ['baked', t('אפוי', 'Baked')], ['fried', t('מטוגן', 'Fried')], ['raw', t('טרי / נא', 'Raw')]];
const oilOf = (f: Foods) => f.table?.byId.get('moh-82104000')?.ref ?? null;

/** The list everyone corrects: what it is, how much, how much of it was eaten, what was added. */
export function DraftList({ draft, setDraft, foods, habits }: { draft: Draft; setDraft: (d: Draft) => void; foods: Foods; habits?: Map<string, Habit> }) {
  const hide = useHide(); const [open, setOpen] = useState<string | null>(null); const [adding, setAdding] = useState(false); const [share, setShare] = useState('');
  const item = draft.items.find((i) => i.id === open); const shown = draft.items.filter((i) => !i.removed);
  const put = async (id: string, f: FoodRef, x: (i: DraftItem, f: FoodRef) => DraftItem) => { const full = await complete(f); setDraft(change(draft, id, (i) => x(i, full))); };
  return <div className="stack">
    <div className="list" data-testid="draft">{shown.map((i) => { const m = itemMacros(i); const habit = habits?.get(normFood(i.name)); const off = !!i.partOf; return <button key={i.id} className={off ? 'n-off' : ''} onClick={() => setOpen(i.id)}>
      <span className="grow"><span className="n-name">{i.name}</span><span className="cap">{off ? t('חלק מהמנה, לא נספר שוב', 'Part of the dish, not counted twice') : <>{i.amount === null ? <span className="warn b">{t('חסרה כמות', 'Amount needed')}</span> : <>{i.low !== null && i.high !== null && i.low !== i.high ? between(i.low, i.high, i.unit) : amount(i.amount, i.unit)}{i.from === 'unknown' && ` · ${FROM.unknown()}`}{i.fraction < 1 && ` · ${t(`נאכלו ${Math.round(i.fraction * 100)}%`, `${Math.round(i.fraction * 100)}% eaten`)}`}</>} · {i.food ? i.food.source === 'ai' ? <span className="warn">{SOURCE.ai()}</span> : SOURCE[i.food.source]() : <span className="warn b">{t('צריך לבחור מזון', 'Choose a food')}</span>}{habit && i.identity !== 'high' ? ` · ${t('יש הצעה לפי תיקונים קודמים', 'Suggestion from past corrections')}` : ''}</>}</span></span>
      {m && !off && <Num className="sub">{hide ? `${gram(m.protein)} ${t('ג׳ חלבון', 'g protein')}` : num(m.kcal)}</Num>}<Pencil size={16} className="chev" aria-hidden /></button>; })}
      <button className="acc" onClick={() => setAdding(true)}><Plus size={20} aria-hidden /><span className="grow b">{t('הוספת פריט', 'Add an item')}</span></button></div>
    {active(draft).length > 1 && <form className="row" onSubmit={(e) => { e.preventDefault(); const r = applyShares(draft, share); if (!r) { toast(t('לא הובן. אפשר גם לבחור חלק בכל פריט', 'Not understood. You can also set a share per item')); return; } setDraft(r.draft); setShare(''); if (r.missed.length) toast(t(`לא נמצא ברשימה: ${r.missed.join(', ')}`, `Not on the list: ${r.missed.join(', ')}`)); }}><input className="input grow" maxLength={200} aria-label={t('מה נאכל בפועל', 'What was actually eaten')} placeholder={t('נשאר משהו? ”חצי מהאורז”', 'Left some? “half the rice”')} value={share} onChange={(e) => setShare(e.target.value)} />{share.trim() && <button className="btn small">{t('עדכון', 'Apply')}</button>}</form>}
    {item && <ItemEditor key={item.id} item={item} parent={draft.items.find((i) => i.id === item.partOf)} habit={habits?.get(normFood(item.name))} foods={foods} onClose={() => setOpen(null)}
      onChange={(f) => setDraft(change(draft, item.id, f))} onFood={(f) => void put(item.id, f, (i, x) => setFood(i, x))} onOil={async (g) => { const o = oilOf(foods); if (!o) return; const full = await complete(o); setDraft(addExtra(draft, item.id, full, g)); }}
      onRemove={() => { const before = draft; setDraft(change(draft, item.id, (i) => ({ ...i, removed: true }))); setOpen(null); toast(t(`${item.name} הוסר`, `${item.name} removed`), () => setDraft(before)); }} />}
    <PickFood open={adding} foods={foods} title={t('הוספת פריט', 'Add an item')} onClose={() => setAdding(false)} onAdd={(m, f) => { setDraft({ ...draft, items: [...draft.items, { ...draftItem(`added-${uid()}`, m.name, { ...f, per100: m.per100 ?? f.per100 }, [], m.grams, m.amountSource) }] }); setAdding(false); }} />
  </div>;
}

function ItemEditor({ item, parent, habit, foods, onClose, onChange, onFood, onOil, onRemove }: { item: DraftItem; parent?: DraftItem; habit?: Habit; foods: Foods; onClose: () => void; onChange: (f: (i: DraftItem) => DraftItem) => void; onFood: (f: FoodRef) => void; onOil: (g: number) => Promise<void>; onRemove: () => void }) {
  const [search, setSearch] = useState(!item.food); const m = itemMacros(item); const prep = prepOf(item.preparation); const suggested = useMemo(() => (habit?.food ? foods.index.find((x) => x.ref.name === habit.food)?.ref ?? null : null), [habit, foods.index]); const step = item.unit === 'ml' ? 50 : 10;
  if (search) return <Sheet open onClose={item.food ? () => setSearch(false) : onClose} title={t('מה זה?', 'What is it?')}><FoodSearch foods={foods} initial={item.food ? '' : item.name} onPick={(f) => { onFood(f); setSearch(false); }} idle={<div className="stack">
    {item.alternatives.length > 0 && <div className="chips">{item.alternatives.map((a) => <Chip key={a} on={false} onClick={() => { const f = foods.table && foods.index.length ? bestFor(a, foods) : null; if (f) { onFood(f); setSearch(false); } else toast(t('אין התאמה במאגר, אפשר לחפש', 'No match in the table, try searching')); }}>{a}</Chip>)}</div>}
    {item.others.length > 0 && <div className="list">{item.others.slice(0, 6).map((f) => <FoodRow key={f.id} f={f} onClick={() => { onFood(f); setSearch(false); }} />)}</div>}</div>} /></Sheet>;
  return <Sheet open onClose={onClose} title={item.name}>
    {parent && <div className="note"><p>{t(`נספר כחלק מ”${parent.name}”.`, `Counted as part of “${parent.name}”.`)}</p><button className="link" onClick={() => onChange((i) => ({ ...i, partOf: null }))}>{t('זו תוספת נפרדת, לספור', 'It is a separate addition, count it')}</button></div>}
    {m ? <MacroRow m={m} kcal /> : <p className="sub">{t('כמה היה מזה?', 'How much of it was there?')}</p>}
    <div className="stack-s"><span className="cap">{t('כמות שהוגשה', 'Amount served')} ({unitName(item.unit)}){item.low !== null && item.high !== null && ` · ${t('הערכה', 'estimate')} ${between(item.low, item.high, item.unit)}`}</span><Stepper decimal label={t('כמות', 'Amount')} value={item.amount === null ? null : Math.round(item.amount * 10) / 10} step={step} max={10000} onChange={(v) => onChange((i) => setAmount(i, v || null))} />
      {(item.food?.servings.length || (habit?.grams && habit.grams !== item.amount)) ? <div className="chips n-scroll">{habit?.grams && habit.grams !== item.amount && <Chip on={false} onClick={() => onChange((i) => setAmount(i, habit.grams))}>{t('כמו שתיקנת קודם', 'As you corrected before')}: {amount(habit.grams, item.unit)}</Chip>}{item.food?.servings.slice(0, 5).map((s) => <Chip key={s.name} on={item.amount === s.g} onClick={() => onChange((i) => setAmount(i, s.g, 'household'))}>{s.name} · {amount(s.g, item.unit)}</Chip>)}</div> : null}</div>
    <div className="stack-s"><span className="cap">{t('כמה מזה נאכל?', 'How much of it was eaten?')}</span><Seg label={t('כמה נאכל', 'Share eaten')} value={item.fraction} onChange={(f) => onChange((i) => ({ ...i, fraction: f }))} options={[...FRACTIONS.map(([f]): [number, string] => [f, f === 1 ? t('הכול', 'All') : f === 0.75 ? '¾' : f === 0.5 ? '½' : '¼']), [0, t('כלום', 'None')]]} /></div>
    <div className="list n-inset"><button onClick={() => setSearch(true)}><span className="grow"><span className="cap" style={{ display: 'block' }}>{t('מזון במאגר', 'Food in the table')}</span><span className="n-name">{item.food?.official ?? item.food?.name}</span><span className="cap">{item.food && SOURCE[item.food.source]()} {item.food?.estimated && <Est />}</span></span><span className="link">{t('החלפה', 'Change')}</span></button></div>
    {suggested && suggested.id !== item.food?.id && <button className="note link" onClick={() => onFood(suggested)}>{t(`בפעמים קודמות תיקנת ל”${suggested.name}”. להחליף?`, `You corrected this to “${suggested.name}” before. Use it?`)}</button>}
    {!item.id.startsWith('extra-') && !item.whole && <div className="stack-s"><span className="cap">{t('אופן ההכנה', 'How it was cooked')}</span><div className="chips n-scroll">{PREPS().map(([k, l]) => <Chip key={k} on={prep === k} onClick={() => onChange((i) => setPreparation(i, l, foods.index))}>{l}</Chip>)}</div></div>}
    {!item.id.startsWith('extra-') && <div className="stack-s"><span className="cap">{t('שמן שנוסף', 'Added oil')}{hiddenFat(item) && ` · ${t('לא ניתן לראות בתמונה', 'cannot be seen in the photo')}`}</span><div className="chips n-scroll">{([[3, t('כפית', '1 tsp')], [SPOON_OIL_G, t('כף', '1 tbsp')], [2 * SPOON_OIL_G, t('2 כפות', '2 tbsp')]] as [number, string][]).map(([g, l]) => <Chip key={g} on={false} disabled={!foods.table} onClick={() => { void onOil(g).then(() => toast(t(`נוסף שמן: ${g} ג׳`, `${g} g oil added`))); onClose(); }}>{l}</Chip>)}{hiddenFat(item) && <Chip on={false} onClick={() => onChange((i) => ({ ...i, unknowns: i.unknowns.filter((u) => !/oil|butter|sauce|dressing|fat|cream|mayo|tahini/.test(u)) }))}>{t('בלי', 'None')}</Chip>}</div></div>}
    <button className="btn primary block" onClick={onClose}>{t('סיום', 'Done')}</button><button className="link danger" style={{ justifySelf: 'center' }} onClick={onRemove}><Trash2 size={17} />{t('זה לא היה בצלחת', 'This was not on the plate')}</button>
  </Sheet>;
}
const bestFor = (name: string, foods: Foods) => matchFood({ names: [name] }, foods.index).best;

/** Search → amount → one line. Used by the scan review and by recipes. */
export function PickFood({ open, onClose, foods, onAdd, title }: { open: boolean; onClose: () => void; foods: Foods; onAdd: (m: MealItem, f: FoodRef) => void; title: string }) {
  const [food, setFoodRef] = useState<FoodRef | null>(null); if (!open) return null; const close = () => { setFoodRef(null); onClose(); };
  return food ? <FoodSheet food={food} label={t('הוספה', 'Add')} onClose={() => setFoodRef(null)} onAdd={(m) => { const f = food; setFoodRef(null); onAdd(m, f); }} /> : <Sheet open onClose={close} title={title}><FoodSearch foods={foods} onPick={setFoodRef} autoFocus /></Sheet>;
}
