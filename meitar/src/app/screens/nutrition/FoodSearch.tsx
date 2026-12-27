import { type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Globe, PencilLine, Search, X } from 'lucide-react';
import type { FoodRef } from '../../../shared/food/calc';
import { useApp } from '../../lib/app';
import { ApiError } from '../../lib/api';
import { searchLocal, searchOnline } from '../../lib/foods';
import { t } from '../../lib/i18n';
import { Main, SOURCE, unitName } from './parts';
import type { Foods } from './useFoods';

export function FoodRow({ f, onClick }: { f: FoodRef; onClick: () => void }) {
  return <button onClick={onClick}><span className="grow"><span className="n-name n-two-lines">{f.name}</span><span className="cap trunc" style={{ display: 'block' }}>{[f.brand, SOURCE[f.source]()].filter(Boolean).join(' · ')}</span></span><span className="n-end"><Main m={f.per100} className="sub" /><span className="cap">{t(`ל-100 ${unitName(f.basis)}`, `per 100 ${unitName(f.basis)}`)}</span></span></button>;
}
/** One search box over own foods and the Israeli table. The network is asked only on tap. */
export function FoodSearch({ foods, onPick, idle, initial = '', autoFocus, extra, onCreate }: { foods: Foods; onPick: (f: FoodRef) => void; idle?: ReactNode; initial?: string; autoFocus?: boolean; extra?: (q: string) => ReactNode; onCreate?: (name: string) => void }) {
  const { account } = useApp(); const [q, setQ] = useState(initial); const slow = useDeferredValue(q); const [net, setNet] = useState<{ q: string; state: 'busy' | 'done' | 'offline' | 'failed'; list: FoodRef[] } | null>(null); const stop = useRef<AbortController | null>(null);
  const list = useMemo(() => (slow.trim() ? searchLocal(slow, foods.own, foods.table) : []), [slow, foods.own, foods.table]); useEffect(() => () => stop.current?.abort(), []);
  const online = async () => { const x = q.trim(); stop.current?.abort(); const c = new AbortController(); stop.current = c; setNet({ q: x, state: 'busy', list: [] }); try { const r = await searchOnline(x, c.signal); const have = new Set(list.map((f) => f.id)); setNet({ q: x, state: 'done', list: r.foods.filter((f) => !have.has(f.id)) }); } catch (e) { if (!c.signal.aborted) setNet({ q: x, state: e instanceof ApiError && e.status === 0 ? 'offline' : 'failed', list: [] }); } };
  const typed = q.trim(); const mine = net && net.q === typed ? net : null;
  return <div className="stack" style={{ gap: 18 }}>
    <div className="n-search"><Search size={20} aria-hidden /><input type="search" enterKeyHint="search" autoComplete="off" autoFocus={autoFocus} maxLength={80} aria-label={t('חיפוש מזון', 'Search foods')} placeholder={t('חיפוש מזון', 'Search foods')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />{q && <button className="icon-btn" aria-label={t('ניקוי', 'Clear')} onClick={() => setQ('')}><X size={18} /></button>}</div>
    {!typed ? idle : <>
      {extra?.(typed)}
      {foods.failed && <div className="note"><p>{t('מאגר המזון לא נטען. החיפוש כולל רק מזונות שלך.', 'The food table did not load. Only your own foods are searched.')}</p><button className="link" onClick={foods.retry}>{t('ניסיון נוסף', 'Try again')}</button></div>}
      {list.length > 0 && <div className="list" data-testid="results">{list.map((f) => <FoodRow key={f.id} f={f} onClick={() => onPick(f)} />)}</div>}
      {!list.length && slow === q && (foods.table || foods.failed) && <p className="sub" style={{ paddingInline: 4 }}>{t(`לא נמצא מזון בשם ”${typed}”.`, `No food called “${typed}”.`)}</p>}
      {mine?.state === 'done' && (mine.list.length ? <div className="list">{mine.list.map((f) => <FoodRow key={f.id} f={f} onClick={() => onPick(f)} />)}</div> : <p className="sub" style={{ paddingInline: 4 }}>{t('גם ברשת לא נמצאה התאמה נוספת.', 'Nothing more was found online.')}</p>)}
      {(mine?.state === 'offline' || mine?.state === 'failed') && <p className="sub" role="alert" style={{ paddingInline: 4 }}>{mine.state === 'offline' ? t('אין חיבור כרגע. המאגר במכשיר ממשיך לעבוד.', 'No connection right now. The table on this device still works.') : t('החיפוש ברשת לא זמין כרגע.', 'Online search is unavailable right now.')}</p>}
      <div className="list">
        {mine?.state !== 'done' && typed.length > 1 && (account ? <button disabled={mine?.state === 'busy'} onClick={() => void online()}><Globe size={20} aria-hidden /><span className="grow">{mine?.state === 'busy' ? t('מחפש…', 'Searching…') : t('לחפש גם במאגרים ברשת', 'Search online databases too')}</span></button> : <Link to="/login"><Globe size={20} aria-hidden /><span className="grow">{t('כניסה לחשבון כדי לחפש גם ברשת', 'Sign in to search online too')}</span></Link>)}
        {onCreate && <button onClick={() => onCreate(typed)}><PencilLine size={20} aria-hidden /><span className="grow">{t('ליצור מזון חדש', 'Create a new food')}</span></button>}
      </div>
    </>}
  </div>;
}
