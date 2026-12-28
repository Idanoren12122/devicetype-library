import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ImageUp } from 'lucide-react';
import type { FoodRef } from '../../../shared/food/calc';
import { useAll, useApp } from '../../lib/app';
import { ApiError } from '../../lib/api';
import { onlineBarcode, ownByBarcode, refOf, validBarcode } from '../../lib/foods';
import { t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { barcodeReader } from '../../lib/scan';
import { toast } from '../../ui/kit';
import { logItems, type Slot, undoLog } from './actions';
import { FoodForm } from './FoodForm';
import { FoodSheet } from './FoodSheet';
import { remember } from './useFoods';

type Cam = 'starting' | 'live' | 'denied' | 'none';
type State = 'idle' | 'busy' | 'missing' | 'offline' | 'guest' | 'failed' | 'unread';
/** Reads the code on the device, then looks for it among own foods, then online. */
export function BarcodeScan({ date, slot, back }: { date: string; slot: Slot; back: string }) {
  const { account } = useApp(); const foods = useAll('food'); const nav = useNavigate(); const video = useRef<HTMLVideoElement>(null); const file = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState<Cam>('starting'); const [n, setN] = useState(0); const [digits, setDigits] = useState(''); const [code, setCode] = useState<string | null>(null); const [state, setState] = useState<State>('idle'); const [food, setFood] = useState<FoodRef | null>(null); const [form, setForm] = useState(false); const busy = useRef(false);
  const known = useRef(foods); useEffect(() => { known.current = foods; }, [foods]);
  const look = useCallback(async (c: string) => {
    if (busy.current) return; busy.current = true; setCode(c); setState('busy'); navigator.vibrate?.(30);
    try { const own = ownByBarcode(c, known.current ?? []); if (own) { setFood(refOf(own)); setState('idle'); return; } if (!account) { setState('guest'); return; } setFood(await onlineBarcode(c)); setState('idle'); }
    catch (e) { setState(e instanceof ApiError ? (e.status === 404 ? 'missing' : e.status === 0 ? 'offline' : e.status === 401 ? 'guest' : 'failed') : 'failed'); }
  }, [account]);
  const reset = () => { busy.current = false; setCode(null); setState('idle'); setFood(null); setDigits(''); };
  useEffect(() => {
    let on = true, stream: MediaStream | null = null, timer: ReturnType<typeof setTimeout>;
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setCam('none'); return; } setCam('starting');
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false }); } catch (e) { if (on) setCam((e as Error).name === 'NotAllowedError' ? 'denied' : 'none'); return; }
      if (!on || !video.current) { stream.getTracks().forEach((x) => x.stop()); return; } video.current.srcObject = stream; await video.current.play().catch(() => {}); if (!on) return; setCam('live');
      let reader: Awaited<ReturnType<typeof barcodeReader>>; try { reader = await barcodeReader(); } catch { if (on) setCam('none'); return; }
      const loop = async () => { if (!on) return; const v = video.current; if (!busy.current && v && v.readyState >= 2) { try { const hit = (await reader.detect(v)).find((x) => validBarcode(x.rawValue)); if (hit && on) void look(hit.rawValue); } catch { /* a frame that cannot be read is skipped */ } } timer = setTimeout(() => void loop(), 220); }; void loop();
    })();
    return () => { on = false; clearTimeout(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, [look, n]);
  const still = async (f: File) => { busy.current = false; try { const b = await createImageBitmap(f); const hit = (await (await barcodeReader()).detect(b)).find((x) => validBarcode(x.rawValue)); b.close(); if (hit) void look(hit.rawValue); else setState('unread'); } catch { setState('unread'); } };
  const ok = validBarcode(digits); const where = `d=${date}&slot=${slot}`;
  return <div className="stack" style={{ gap: 20 }}>
    {cam !== 'denied' && cam !== 'none' && <div className="n-cam" role="img" aria-label={t('תמונת המצלמה', 'Camera view')}><video ref={video} muted playsInline /></div>}
    {cam === 'live' && state === 'idle' && <p className="sub n-mid">{t('לכוון את הברקוד למסגרת', 'Point the frame at the barcode')}</p>}
    {cam === 'denied' && <div className="note" role="status"><p className="b">{t('הגישה למצלמה חסומה', 'Camera access is blocked')}</p><p className="sub">{t('אפשר לאשר בהגדרות הדפדפן לאתר הזה, או להקליד את המספר.', 'Allow it for this site in the browser settings, or type the number.')}</p><button className="link" onClick={() => setN(n + 1)}>{t('ניסיון נוסף', 'Try again')}</button></div>}
    {cam === 'none' && <p className="sub" role="status">{t('אין מצלמה זמינה. אפשר להקליד את המספר או לבחור תמונה.', 'No camera is available. Type the number or choose a photo.')}</p>}
    <form className="row" onSubmit={(e) => { e.preventDefault(); if (ok) { busy.current = false; void look(digits); } }}><input className="input grow" inputMode="numeric" dir="ltr" maxLength={14} aria-label={t('מספר הברקוד', 'Barcode number')} placeholder="7290000000000" value={digits} aria-invalid={digits.length > 12 && !ok} onChange={(e) => setDigits(e.target.value.replace(/\D/g, ''))} /><button className="btn primary" disabled={!ok || state === 'busy'}>{t('חיפוש', 'Look up')}</button></form>
    {digits.length > 12 && !ok && <p className="bad" role="alert">{t('המספר לא תקין. כדאי לבדוק את הספרות.', 'That number is not valid. Check the digits.')}</p>}
    <button className="link n-self" onClick={() => file.current?.click()}><ImageUp size={18} />{t('ברקוד מתמונה', 'Barcode from a photo')}</button><input ref={file} data-testid="barcode-file" type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void still(f); }} />
    {state !== 'idle' && <div className="note stack" role="status">
      {state === 'busy' ? <p>{t('מחפש את המוצר…', 'Looking for the product…')}</p> : state === 'unread' ? <p>{t('לא נמצא ברקוד בתמונה.', 'No barcode was found in the photo.')}</p> : <><p className="b">{state === 'missing' ? t('המוצר לא נמצא במאגר', 'This product is not in the database') : state === 'offline' ? t('אין חיבור, והמוצר לא שמור במכשיר', 'No connection, and this product is not saved here') : state === 'guest' ? t('המוצר לא שמור אצלך', 'This product is not among your foods') : t('המאגר לא זמין כרגע', 'The database is unavailable right now')} <span className="num cap">{code}</span></p>
        <p className="sub">{state === 'guest' && <><Link to="/login">{t('כניסה לחשבון', 'Sign in')}</Link> {t('כדי לחפש ברשת. ', 'to search online. ')}</>}{t('אפשר להוסיף אותו פעם אחת מהתווית, ובפעם הבאה הסריקה תזהה אותו.', 'Add it once from its label and the next scan will know it.')}</p>
        <div className="row wrap"><button className="btn primary small" onClick={() => setForm(true)}>{t('מילוי מהתווית', 'Fill in from the label')}</button>{account && state !== 'offline' && <Link className="btn small" to={`/nutrition/scan?${where}&mode=label&code=${code}`}>{t('צילום התווית', 'Photograph the label')}</Link>}{(state === 'offline' || state === 'failed') && <button className="btn small" onClick={() => { busy.current = false; void look(code!); }}>{t('ניסיון נוסף', 'Try again')}</button>}</div></>}
      {state !== 'busy' && <button className="link" onClick={reset}>{t('סריקה חדשה', 'Scan again')}</button>}</div>}
    <FoodForm open={form} start={{ barcode: code }} onClose={() => setForm(false)} onSaved={(f) => { setForm(false); setState('idle'); setFood(f); }} />
    <FoodSheet food={food} slot={slot} onClose={reset} onAdd={async (i, s) => { await remember(food!); const id = await logItems([i], { date, slot: s }); toast(t(`${i.name}: נוסף ל${tl(SLOT[s])}`, `${i.name}: added to ${tl(SLOT[s]).toLowerCase()}`), () => undoLog(id)); nav(back, { replace: true }); }} />
  </div>;
}
