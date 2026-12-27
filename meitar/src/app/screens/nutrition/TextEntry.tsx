import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { MEAL_SLOTS, type MealItem } from '../../../shared/model';
import { type Draft, draftFromText, draftItem, toMealItems, totals, unresolved } from '../../../shared/food/scan';
import { useApp } from '../../lib/app';
import { complete, refFromItem } from '../../lib/foods';
import { t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { analyseText } from '../../lib/scan';
import { Seg, Sheet } from '../../ui/kit';
import type { Slot } from './actions';
import { ConsentSheet } from './Consent';
import { MacroRow } from './parts';
import { DraftList } from './Review';
import type { Foods } from './useFoods';

/** "200 גרם חזה עוף, 2 ביצים וחצי כוס אורז" → lines to check → diary. Read on the device; AI only by choice. */
export function TextEntry({ open, onClose, foods, slot, onAdd, initial = '' }: { open: boolean; onClose: () => void; foods: Foods; slot: Slot; onAdd: (items: MealItem[], slot: Slot) => Promise<void>; initial?: string }) { return open ? <Body {...{ onClose, foods, slot, onAdd, initial }} /> : null; }
function Body({ onClose, foods, slot, onAdd, initial }: { onClose: () => void; foods: Foods; slot: Slot; onAdd: (items: MealItem[], slot: Slot) => Promise<void>; initial: string }) {
  const { account, features, prefs } = useApp(); const [text, setText] = useState(initial); const [draft, setDraft] = useState<Draft | null>(null); const [when, setWhen] = useState(slot); const [ask, setAsk] = useState(false); const [state, setState] = useState<'idle' | 'busy' | 'failed' | 'empty'>('idle'); const stop = useRef<AbortController | null>(null); const [saving, setSaving] = useState(false);
  useEffect(() => () => stop.current?.abort(), []);
  const read = async () => { const d = draftFromText(text, foods.index); if (!d.items.length) { setState('empty'); return; } const items = await Promise.all(d.items.map(async (i) => (i.food ? { ...i, food: await complete(i.food) } : i))); setState('idle'); setDraft({ ...d, items }); };
  const ai = async () => { const c = new AbortController(); stop.current = c; setState('busy'); try { const l = await analyseText(text, c.signal); if (!l.length) { setState('empty'); return; } setDraft({ answers: {}, items: l.map((m, n) => { const f = refFromItem(m); return { ...draftItem(`ai-${n}`, m.name, f ? { ...f, id: f.id.startsWith('item-') ? `ai-text-${n}` : f.id } : null, [], m.grams, 'unknown'), preparation: m.preparation }; }) }); setState('idle'); } catch { if (!c.signal.aborted) setState('failed'); } };
  const total = draft && totals(draft); const open = draft ? unresolved(draft).length : 0; const items = draft ? toMealItems(draft) : [];
  return <Sheet open onClose={onClose} title={draft ? t('זה מה שהבנתי', 'Here is what was understood') : t('לכתוב מה אכלת', 'Write what you ate')}>
    {!draft ? <><textarea className="input" rows={3} autoFocus maxLength={1000} aria-label={t('מה אכלת', 'What you ate')} placeholder={t('200 גרם חזה עוף, 2 ביצים, חצי כוס אורז', '200 g chicken breast, 2 eggs, half cup rice')} value={text} onChange={(e) => { setText(e.target.value); setState('idle'); }} />
      {state === 'empty' && <p className="sub" role="status">{t('לא זוהה מזון בטקסט. אפשר להפריד בפסיקים.', 'No food was found in the text. Try separating with commas.')}</p>}{state === 'failed' && <p className="sub" role="alert">{t('הפענוח לא זמין כרגע. אפשר להמשיך עם הפענוח במכשיר.', 'AI reading is unavailable right now. Reading on this device still works.')}</p>}
      <button className="btn primary block" disabled={!text.trim() || (!foods.table && !foods.failed) || state === 'busy'} onClick={() => void read()}>{t('המשך לבדיקה', 'Continue to review')}</button>
      {account && features.ai && (state === 'busy' ? <button className="btn block" onClick={() => { stop.current?.abort(); setState('idle'); }}>{t('ביטול הפענוח', 'Stop')}</button> : <button className="btn block" disabled={!text.trim()} onClick={() => (prefs.aiConsent ? void ai() : setAsk(true))}><Sparkles size={18} aria-hidden />{t('פענוח עם AI', 'Read with AI')}</button>)}
      <ConsentSheet kind="text" open={ask} onClose={() => setAsk(false)} onAgree={() => { setAsk(false); void ai(); }} /></>
      : <>{total && items.length > 0 && <MacroRow m={total.macros} kcal />}<DraftList draft={draft} setDraft={setDraft} foods={foods} /><Seg label={t('ארוחה', 'Meal')} value={when} onChange={setWhen} options={MEAL_SLOTS.map((s) => [s, tl(SLOT[s])])} />
        {open > 0 && <p className="sub" role="status">{t(`${open === 1 ? 'פריט אחד צריך' : `${open} פריטים צריכים`} השלמה לפני ההוספה.`, `${open} item${open > 1 ? 's need' : ' needs'} a detail before adding.`)}</p>}
        <button className="btn primary block" disabled={!items.length || open > 0 || saving} onClick={async () => { setSaving(true); await onAdd(items, when); }}>{t('הוספה ליומן', 'Add to diary')}</button><button className="link" style={{ justifySelf: 'center' }} onClick={() => setDraft(null)}>{t('חזרה לטקסט', 'Back to the text')}</button></>}
  </Sheet>;
}
