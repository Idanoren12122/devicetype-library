import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Star, Trash2 } from 'lucide-react';
import { MEAL_SLOTS, type MealItem } from '../../../shared/model';
import { editAmount } from '../../../shared/food/calc';
import { get } from '../../lib/db';
import { refFromItem, setFavorite } from '../../lib/foods';
import { num, t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { Seg, Sheet, Stepper, toast } from '../../ui/kit';
import { changeItem, type Slot } from './actions';
import { NutrientList } from './Nutrients';
import { FRACTIONS, FROM, MacroRow, SOURCE, unitName } from './parts';

/** Fix a line already in the diary: amount, share eaten, meal, or delete. Uses the values stored with the line. */
export function ItemSheet({ edit, onClose }: { edit: { meal: string; index: number; item: MealItem; slot: Slot } | null; onClose: () => void }) {
  const [item, setItem] = useState(edit?.item ?? null); const [slot, setSlot] = useState<Slot>(edit?.slot ?? 'snack'); const [grams, setGrams] = useState<number | null>(edit?.item.grams ?? null); const [factor, setFactor] = useState<number | null>(1); const [more, setMore] = useState(false);
  const saved = useLiveQuery(async () => (edit?.item.foodId ? ((await get('food', edit.item.foodId)) ?? null) : null), [edit?.item.foodId]); if (!edit || !item) return null;
  const weighed = item.grams !== null; const view = weighed ? item : editAmount(edit.item, { factor: factor ?? 0 }); const ref = refFromItem(item); const bad = weighed ? !grams : !factor;
  const save = async () => { const undo = await changeItem(edit.meal, edit.index, view, slot); toast(t('עודכן', 'Updated'), undo); onClose(); };
  return <Sheet open onClose={onClose} title={item.name} action={ref && !item.foodId?.startsWith('ai-') ? <button className="icon-btn" aria-pressed={!!saved?.favorite} aria-label={t('מועדף', 'Favourite')} onClick={() => void setFavorite(ref, !saved?.favorite)}><Star size={21} className={saved?.favorite ? 'acc' : ''} fill={saved?.favorite ? 'currentColor' : 'none'} /></button> : undefined}>
    <MacroRow m={view.macros} kcal />
    {weighed ? <div className="stack-s"><span className="cap">{t('כמות', 'Amount')} ({unitName(item.unit)})</span><Stepper decimal label={t('כמות', 'Amount')} value={grams} step={item.unit === 'ml' ? 50 : 10} max={10000} onChange={(v) => { setGrams(v); if (v) setItem(editAmount(edit.item, { amount: v, fraction: item.fraction })); }} /></div> : <div className="stack-s"><span className="cap">{t('כפולה של מה שתועד', 'Multiple of what was logged')}</span><Stepper decimal label={t('כפולה', 'Multiple')} value={factor} step={0.5} max={20} onChange={setFactor} /></div>}
    {weighed && <div className="stack-s"><span className="cap">{t('כמה מזה נאכל?', 'How much of it was eaten?')}</span><Seg label={t('כמה נאכל', 'Share eaten')} value={item.fraction} onChange={(f) => setItem(editAmount(item, { fraction: f }))} options={FRACTIONS.map(([f, l]) => [f, f === 1 ? t('הכול', 'All') : l])} /></div>}
    <Seg label={t('ארוחה', 'Meal')} value={slot} onChange={setSlot} options={MEAL_SLOTS.map((s) => [s, tl(SLOT[s])])} />
    <button className="btn primary block" disabled={bad} onClick={() => void save()}>{t('שמירה', 'Save')}</button>
    <div className="row between"><button className="link" aria-expanded={more} onClick={() => setMore(!more)}>{t('כל הערכים', 'All values')}</button><button className="link danger" onClick={async () => { const undo = await changeItem(edit.meal, edit.index, null); toast(t('נמחק', 'Deleted'), undo); onClose(); }}><Trash2 size={17} />{t('מחיקה', 'Delete')}</button></div>
    {more && <NutrientList items={[view]} />}
    <p className="cap">{t('מקור', 'Source')}: {SOURCE[item.source]()}{item.sourceVersion && item.source === 'moh' ? ` · ${item.sourceVersion}` : ''} · {FROM[view.amountSource]()}{item.range && ` (${num(item.range.low)}–${num(item.range.high)} ${unitName(item.unit)})`}</p>
  </Sheet>;
}
