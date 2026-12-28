import { useRef, useState } from 'react';
import type { Food, Micro } from '../../../shared/model';
import { MICRO_UNITS } from '../../../shared/model';
import { doubt, type FoodRef, type LabelGap, labelPer100, type LabelValues } from '../../../shared/food/calc';
import { num, t, tl } from '../../lib/i18n';
import { uid } from '../../lib/training';
import { saveFood, validBarcode } from '../../lib/foods';
import { Field, NumInput, Seg, Sheet } from '../../ui/kit';
import { MICRO } from './Nutrients';

export interface FormStart { id?: string; name?: string; brand?: string; barcode?: string | null; label?: LabelValues; servings?: Food['servings']; fromPhoto?: boolean; estimated?: boolean }
const EMPTY: LabelValues = { basis: 'g', servingSize: null, servingUnit: 'g', energyUnit: 'kcal', energy: null, protein: null, carbs: null, fat: null, fiber: null };
const MORE: Micro[] = ['sugars', 'satFat', 'sodium', 'calcium', 'iron'];
const GAP: Record<LabelGap, () => string> = { servingSize: () => t('גודל המנה', 'serving size'), energy: () => t('אנרגיה', 'energy'), protein: () => t('חלבון', 'protein'), carbs: () => t('פחמימות', 'carbs'), fat: () => t('שומן', 'fat') };
/** A food from its label, exactly as printed: per 100 g, per 100 ml or per serving, in kcal or kJ. */
export function FoodForm({ open, start, onClose, onSaved }: { open: boolean; start: FormStart; onClose: () => void; onSaved: (f: FoodRef) => void }) { return open ? <Form start={start} onClose={onClose} onSaved={onSaved} /> : null; }
function Form({ start, onClose, onSaved }: { start: FormStart; onClose: () => void; onSaved: (f: FoodRef) => void }) {
  const [name, setName] = useState(start.name ?? ''); const [brand, setBrand] = useState(start.brand ?? ''); const [code, setCode] = useState(start.barcode ?? ''); const [l, setL] = useState<LabelValues>(start.label ?? EMPTY); const [tried, setTried] = useState(false); const [more, setMore] = useState(!!start.label?.micros && Object.keys(start.label.micros).length > 0);
  const [unitLabel, setUnitLabel] = useState(start.servings?.[0]?.name ?? ''); const [newId] = useState(uid); const [unitG, setUnitG] = useState<number | null>(start.servings?.[0]?.g ?? null);
  const set = (x: Partial<LabelValues>) => setL({ ...l, ...x }); const r = labelPer100(l); const ok = 'per100' in r ? r : null; const bad = ok ? doubt(ok.per100, ok.basis) : null; const codeBad = code !== '' && !validBarcode(code);
  // Not `once`: the next sheet opens at once, and its own button must answer right away.
  const busy = useRef(false); const save = async () => {
    setTried(true); if (codeBad) setMore(true); if (!ok || !name.trim() || bad === 'impossible' || codeBad) return; const servings: Food['servings'] = [...(l.basis === 'serving' && l.servingSize ? [{ name: t('מנה', 'serving'), g: l.servingSize }] : []), ...(unitLabel.trim() && unitG ? [{ name: unitLabel.trim(), g: unitG }] : []), ...(start.servings ?? []).slice(1)].filter((x, i, all) => all.findIndex((y) => y.name === x.name) === i).slice(0, 20);
    // A new name or barcode does not make estimated values exact; new values from the label do.
    const was = start.label && start.estimated ? labelPer100(start.label) : null; const same = !!was && 'per100' in was && was.basis === ok.basis && (['kcal', 'protein', 'carbs', 'fat'] as const).every((k) => Math.abs(was.per100[k] - ok.per100[k]) < 1e-6);
    if (busy.current) return; busy.current = true;
    const f: FoodRef = { id: start.id ?? newId, name: name.trim(), brand: brand.trim(), barcode: code || null, per100: ok.per100, basis: ok.basis, density: null, preparation: null, servings, source: 'user', sourceId: null, sourceVersion: null, estimated: same };
    try { await saveFood(f, { name: f.name, brand: f.brand, barcode: f.barcode, per100: f.per100, basis: f.basis, servings, source: 'user', estimated: same }); } finally { busy.current = false; }
    onSaved(f);
  };
  const value = (k: 'protein' | 'carbs' | 'fat' | 'fiber', text: string) => <Field label={text}><NumInput decimal value={l[k]} onChange={(v) => set({ [k]: v })} max={1000} placeholder={k === 'fiber' ? '–' : ''} aria-invalid={tried && k !== 'fiber' && l[k] === null} /></Field>;
  return <Sheet open onClose={onClose} title={start.id ? t('עריכת מזון', 'Edit food') : start.fromPhoto ? t('בדיקת התווית', 'Check the label') : t('מזון חדש', 'New food')}>
    {start.fromPhoto && <p className="sub">{t('להשוות למה שכתוב על האריזה. שדה ריק = לא זוהה.', 'Compare with the package. An empty field was not read.')}</p>}
    <Field label={t('שם', 'Name')}><input maxLength={200} value={name} aria-invalid={tried && !name.trim()} onChange={(e) => setName(e.target.value)} /></Field>
    <Seg label={t('הערכים מתייחסים ל', 'Values are per')} value={l.basis} onChange={(basis) => set({ basis })} options={[['g', t('100 ג׳', '100 g')], ['ml', t('100 מ״ל', '100 ml')], ['serving', t('מנה', 'Serving')]]} />
    {l.basis === 'serving' && <div className="n-two"><Field label={t('גודל מנה', 'Serving size')}><NumInput decimal value={l.servingSize} onChange={(servingSize) => set({ servingSize })} max={5000} aria-invalid={tried && !l.servingSize} /></Field><div className="field"><span>{t('יחידה', 'Unit')}</span><Seg label={t('יחידת המנה', 'Serving unit')} value={l.servingUnit} onChange={(servingUnit) => set({ servingUnit })} options={[['g', t('ג׳', 'g')], ['ml', t('מ״ל', 'ml')]]} /></div></div>}
    <div className="n-two"><Field label={t('אנרגיה', 'Energy')}><NumInput decimal value={l.energy} onChange={(energy) => set({ energy })} max={40000} aria-invalid={tried && l.energy === null} /></Field><div className="field"><span>{t('יחידה', 'Unit')}</span><Seg label={t('יחידת אנרגיה', 'Energy unit')} value={l.energyUnit} onChange={(energyUnit) => set({ energyUnit })} options={[['kcal', t('קק״ל', 'kcal')], ['kj', 'kJ']]} /></div></div>
    <div className="n-two">{value('protein', t('חלבון (ג׳)', 'Protein (g)'))}{value('carbs', t('פחמימות (ג׳)', 'Carbs (g)'))}{value('fat', t('שומן (ג׳)', 'Fat (g)'))}{value('fiber', t('סיבים (ג׳)', 'Fibre (g)'))}</div>
    <button className="link" style={{ justifySelf: 'start' }} aria-expanded={more} onClick={() => setMore(!more)}>{t('עוד פרטים', 'More details')}</button>
    {more && <><div className="n-two">{MORE.map((k) => <Field key={k} label={`${tl(MICRO[k])} (${MICRO_UNITS[k] === 'mg' ? t('מ״ג', 'mg') : t('ג׳', 'g')})`}><NumInput decimal placeholder="–" value={l.micros?.[k] ?? null} onChange={(v) => { const m = { ...l.micros }; if (v === null) delete m[k]; else m[k] = v; set({ micros: m }); }} max={100000} /></Field>)}<Field label={t('מותג', 'Brand')}><input maxLength={120} value={brand} onChange={(e) => setBrand(e.target.value)} /></Field></div>
      <Field label={t('ברקוד', 'Barcode')}><input inputMode="numeric" dir="ltr" maxLength={14} value={code} aria-invalid={codeBad} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
      <div className="n-two"><Field label={t('שם יחידה, למשל פרוסה', 'A unit, e.g. slice')}><input maxLength={60} value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} /></Field><Field label={t('משקל יחידה', 'Weight of one')}><NumInput decimal value={unitG} onChange={setUnitG} max={5000} /></Field></div></>}
    {l.basis === 'serving' && ok && <p className="cap">{t('ל-100', 'Per 100')}: <span className="num">{num(ok.per100.kcal)}</span> {t('קק״ל', 'kcal')} · {t('חלבון', 'protein')} <span className="num">{num(ok.per100.protein, 1)}</span></p>}
    {tried && !name.trim() && <p className="bad" role="alert">{t('חסר שם.', 'A name is missing.')}</p>}{tried && !ok && 'missing' in r && <p className="bad" role="alert">{t('חסר', 'Missing')}: {r.missing.map((k) => GAP[k]()).join(', ')}</p>}{tried && codeBad && <p className="bad" role="alert">{t('הברקוד לא תקין.', 'The barcode is not valid.')}</p>}
    {bad === 'impossible' ? <p className="bad" role="alert">{t('הערכים האלה לא אפשריים ל-100. כדאי לבדוק את הבסיס ואת היחידות.', 'These values are not possible per 100. Check the basis and the units.')}</p> : bad === 'energy' && <p className="sub">{t('האנרגיה לא מתאימה לסכום המאקרו. כדאי להשוות שוב לתווית.', 'The energy does not fit the macros. Compare with the label again.')}</p>}
    <button className="btn primary block" onClick={() => void save()}>{t('שמירה', 'Save')}</button>
  </Sheet>;
}
