import { useState } from 'react';
import { Apple, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import type { Food, WithId } from '../../../shared/model';
import { normFood } from '../../../shared/food/text';
import { useAll } from '../../lib/app';
import { patch, put, remove, withoutId } from '../../lib/db';
import { t } from '../../lib/i18n';
import { Page, toast } from '../../ui/kit';
import { FoodForm, type FormStart } from './FoodForm';
import { Main, SOURCE, unitName } from './parts';

const startOf = (f: WithId<Food>): FormStart => ({ id: f.id, name: f.name, brand: f.brand, barcode: f.barcode, servings: f.servings, estimated: f.estimated, label: { basis: f.basis, servingSize: null, servingUnit: f.basis, energyUnit: 'kcal', energy: f.per100.kcal, protein: f.per100.protein, carbs: f.per100.carbs, fat: f.per100.fat, fiber: f.per100.fiber, ...(f.per100.micros ? { micros: f.per100.micros } : {}) } });
const fixed = (f: Food) => f.source === 'moh' || f.source === 'ai';
export default function MyFoods() {
  const foods = useAll('food'); const [form, setForm] = useState<FormStart | null>(null); const [q, setQ] = useState(''); const n = normFood(q); const list = (foods ?? []).filter((f) => !n || normFood(`${f.name} ${f.brand}`).includes(n)).sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
  const body = (f: WithId<Food>) => <span className="grow"><span className="n-name trunc">{f.name}</span><span className="cap">{[f.brand, SOURCE[f.source]()].filter(Boolean).join(' · ')} · <Main m={f.per100} /> {t(`ל-100 ${unitName(f.basis)}`, `per 100 ${unitName(f.basis)}`)}</span></span>;
  return <Page title={t('המזונות שלי', 'My foods')} back="/nutrition" action={foods?.length ? <button className="icon-btn tint" aria-label={t('מזון חדש', 'New food')} onClick={() => setForm({})}><Plus size={22} /></button> : undefined}>
    {(foods?.length ?? 0) > 8 && <input className="input" type="search" aria-label={t('חיפוש', 'Search')} placeholder={t('חיפוש', 'Search')} value={q} onChange={(e) => setQ(e.target.value)} />}
    {foods?.length === 0 && <div className="empty"><Apple size={34} className="acc" aria-hidden /><h2>{t('עוד אין מזונות שמורים', 'No saved foods yet')}</h2><p>{t('מזון שיצרת, סרקת או סימנת כמועדף יופיע כאן.', 'Foods you create, scan or mark as favourites appear here.')}</p><button className="btn primary" onClick={() => setForm({})}>{t('מזון חדש', 'New food')}</button></div>}
    {list.length > 0 && <div className="list">{list.map((f) => <div key={f.id} className="n-line">{fixed(f) ? <div className="n-fixed">{body(f)}</div> : <button onClick={() => setForm(startOf(f))}>{body(f)}<Pencil size={16} className="chev" aria-hidden /></button>}<button className="icon-btn" aria-pressed={f.favorite} aria-label={t(`מועדף: ${f.name}`, `Favourite: ${f.name}`)} onClick={() => void patch('food', f.id, { favorite: !f.favorite })}><Star size={20} className={f.favorite ? 'acc' : ''} fill={f.favorite ? 'currentColor' : 'none'} /></button><button className="icon-btn" aria-label={t(`מחיקת ${f.name}`, `Delete ${f.name}`)} onClick={async () => { await remove('food', f.id); toast(t('נמחק. היומן לא השתנה', 'Deleted. The diary is unchanged'), () => put('food', f.id, withoutId(f) as Food)); }}><Trash2 size={18} /></button></div>)}</div>}
    <FoodForm key={form?.id ?? 'new'} open={!!form} start={form ?? {}} onClose={() => setForm(null)} onSaved={() => { setForm(null); toast(t('נשמר', 'Saved')); }} />
  </Page>;
}
