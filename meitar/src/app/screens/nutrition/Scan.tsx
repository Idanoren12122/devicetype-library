import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Crop as CropIcon, Images, Trash2 } from 'lucide-react';
import { MEAL_SLOTS, type Scan as ScanRow, type WithId } from '../../../shared/model';
import { MealScanResult, type ScanLabel } from '../../../shared/meal-scan';
import { activeTarget, sum } from '../../../shared/engine/nutrition';
import { type FoodRef, type LabelValues, SPOON_OIL_G } from '../../../shared/food/calc';
import { answer, change, type Draft, draftFromItems, draftFromScan, habits as habitsOf, leftovers, toMealItems, totals, unresolved } from '../../../shared/food/scan';
import { useAll, useApp } from '../../lib/app';
import { api } from '../../lib/api';
import { byA, get } from '../../lib/db';
import { complete } from '../../lib/foods';
import { getLang, num, t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { analyse, confirmItems, confirmScan, type Crop, discardScan, dropPhotoDraft, ImageError, keepPhotoDraft, photoDrafts, prepare, type Prepared, ScanError, type ScanFailure, storeReading, undoScan } from '../../lib/scan';
import { uid } from '../../lib/training';
import { Num, Page, Section, Seg, Sheet, toast } from '../../ui/kit';
import { logItems, type Slot, today as now, undoLog } from './actions';
import { useWhere } from './Add';
import { BarcodeScan } from './BarcodeScan';
import { ConsentSheet } from './Consent';
import { CropSheet } from './Crop';
import { FoodForm, type FormStart } from './FoodForm';
import { FoodSheet } from './FoodSheet';
import { NutrientSheet } from './Nutrients';
import { gram, MacroRow, useHide } from './parts';
import { DraftList } from './Review';
import { remember, useFoods } from './useFoods';

/** Photos of readings still on screen. In memory only: closing the app forgets them. */
const seen = new Map<string, { images: Blob[]; slot: Slot; code: string | null }>();
type Mode = 'plate' | 'label' | 'barcode';
const dayUrl = (d: string) => `/nutrition${d === now() ? '' : `?d=${d}`}`;
export default function Scan() { const { id } = useParams(); return id ? <Reading key={id} id={id} /> : <Capture />; }

const nothing = () => t('לא נוסף דבר ליומן.', 'Nothing was added to the diary.'), others = () => t('הזנה ידנית וברקוד ממשיכים לעבוד.', 'Manual entry and barcodes still work.');
const FAIL: Record<Exclude<ScanFailure, 'cancelled'>, () => [title: string, body: string]> = {
  offline: () => [t('אין חיבור', 'No connection'), t('אפשר לשמור את התמונה במכשיר ולנתח אחר כך, או להזין ידנית.', 'Keep the photo on this device and analyse it later, or enter the meal yourself.')],
  timeout: () => [t('הניתוח נמשך יותר מדי', 'The analysis took too long'), nothing()], signed_out: () => [t('צריך להיכנס שוב לחשבון', 'Please sign in again'), t('התמונה לא נותחה.', 'The photo was not analysed.')],
  limit: () => [t('הגעת למכסת הניתוחים להיום', 'You reached today’s analysis limit'), others()], slow_down: () => [t('יותר מדי בקשות ברצף', 'Too many requests in a row'), t('אפשר לנסות שוב בעוד דקה.', 'Try again in a minute.')],
  budget: () => [t('תקציב הניתוחים של השרת נוצל', 'The server’s analysis budget is used up'), others()], unavailable: () => [t('ניתוח תמונות לא זמין כרגע', 'Photo analysis is unavailable'), others()],
  busy: () => [t('השירות עמוס כרגע', 'The service is busy'), t('אפשר לנסות שוב בעוד דקה.', 'Try again in a minute.')], refused: () => [t('השירות לא ניתח את התמונה הזאת', 'The service would not analyse this photo'), t('כדאי לצלם רק את האוכל, או להזין ידנית.', 'Photograph only the food, or enter it yourself.')],
  image: () => [t('השרת לא קיבל את התמונה', 'The server did not accept the photo'), t('כדאי לצלם מחדש.', 'Please take the photo again.')], failed: () => [t('הניתוח לא הצליח', 'The analysis did not work'), nothing()],
};
interface Shot { p: Prepared; url: string }
const shot = (p: Prepared): Shot => ({ p, url: URL.createObjectURL(p.blob) });

function Capture() {
  const { date, slot, q } = useWhere(); const [params, setParams] = useSearchParams(); const nav = useNavigate(); const { account, features, prefs } = useApp(); const draftId = q.get('draft'); const code = q.get('code'); const raw = q.get('mode');
  const mode: Mode = raw === 'label' || raw === 'barcode' ? raw : 'plate'; const label = mode === 'label'; const setMode = (m: Mode) => { const p = new URLSearchParams(params); p.set('mode', m); setParams(p, { replace: true }); };
  const [shots, setShots] = useState<Shot[]>([]); const [hint, setHint] = useState(''); const [state, setState] = useState<'idle' | 'preparing' | 'sending'>('idle'); const [problem, setProblem] = useState<{ title: string; body: string; keep?: boolean } | null>(null); const [ask, setAsk] = useState(false); const [crop, setCrop] = useState<number | null>(null); const [form, setForm] = useState(false); const [food, setFood] = useState<FoodRef | null>(null); const [where, setWhere] = useState({ date, slot });
  const [left, setLeft] = useState<number | null>(null); useEffect(() => { if (!account || !features.ai || state !== 'idle') return; const c = new AbortController(); api<{ scans: { used: number; limit: number } }>('/ai/usage', { signal: c.signal }).then((r) => setLeft(Math.max(0, r.scans.limit - r.scans.used)), () => {}); return () => c.abort(); }, [account, features.ai, state]);
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null); const stop = useRef<AbortController | null>(null); const urls = useRef<Shot[]>([]); useEffect(() => { urls.current = shots; }, [shots]);
  useEffect(() => () => { stop.current?.abort(); urls.current.forEach((s) => URL.revokeObjectURL(s.url)); }, []);
  useEffect(() => { if (!draftId) return; let on = true; void (async () => { const d = (await photoDrafts()).find((x) => x.id === draftId); if (!d || !on) return; const l = await Promise.all(d.images.map((b) => prepare(b, { label: d.label }))); if (!on) return; setShots(l.map(shot)); setHint(d.hint); setWhere({ date: d.date, slot: d.slot }); })(); return () => { on = false; }; }, [draftId]);
  const manual = `/nutrition/add?d=${where.date}&slot=${where.slot}`;
  const take = async (f: Blob, at: number | null, c?: Crop) => {
    setProblem(null); setState('preparing');
    try { const s = shot(await prepare(f, { crop: c, label })); setShots((l) => (at !== null && l[at] ? l.map((x, i) => (i === at ? s : x)) : [...l, s].slice(0, 2))); }
    catch (e) { const k = e instanceof ImageError ? e.code : 'unsupported'; setProblem(k === 'too_small' ? { title: t('התמונה קטנה מדי', 'The photo is too small'), body: t('כדאי לצלם מקרוב יותר.', 'Try a closer photo.') } : k === 'too_large' ? { title: t('הקובץ גדול מדי', 'The file is too large'), body: t('כדאי לבחור תמונה אחרת.', 'Choose another photo.') } : { title: t('הדפדפן לא יודע לפתוח את הקובץ', 'This browser cannot open the file'), body: t('תמונות HEIC נפתחות רק במכשירים שתומכים בהן. אפשר לצלם מחדש או לבחור JPEG.', 'HEIC photos open only on devices that support them. Take a new photo or choose a JPEG.') }); }
    finally { setState('idle'); }
  };
  const send = async () => {
    const c = new AbortController(); stop.current = c; setProblem(null); setState('sending'); const images = shots.map((s) => s.p.blob); const id = uid();
    try {
      const r = await analyse(images, { hint, signal: c.signal }); if (c.signal.aborted) return; if (draftId) await dropPhotoDraft(draftId);
      if (r.status !== 'needs_review' || (!r.items.length && !r.label)) { setProblem(r.status === 'no_food' ? { title: t('לא נמצא אוכל בתמונה', 'No food was found in the photo'), body: t('אפשר לצלם שוב או להזין ידנית. לא נוסף דבר ליומן.', 'Take another photo or enter it yourself. Nothing was added.') } : { title: t('אי אפשר לנתח את התמונה', 'This photo cannot be analysed'), body: r.reason || t('כדאי לצלם שוב באור טוב, מלמעלה או בזווית.', 'Try again in good light, from above or at an angle.') }); setState('idle'); return; }
      seen.set(id, { images, slot: where.slot, code }); await storeReading(id, r, where.date); nav(`/nutrition/scan/${id}`, { replace: true });
    } catch (e) { setState('idle'); const k = e instanceof ScanError ? e.kind : 'failed'; if (k === 'cancelled') return; const [title, body] = FAIL[k](); setProblem({ title, body, keep: k !== 'image' && k !== 'refused' }); }
  };
  const go = () => (prefs.photoConsent ? void send() : setAsk(true)); const keep = async () => { try { await keepPhotoDraft({ id: draftId ?? uid(), at: Date.now(), ...where, label, hint, images: shots.map((s) => s.p.blob) }); } catch { toast(t('התמונה לא נשמרה. ייתכן שאין מקום במכשיר, או שזו גלישה פרטית.', 'The photo wasn’t kept. The device may be out of space, or this is private browsing.')); return; } toast(t('התמונה נשמרה במכשיר בלבד', 'The photo is kept on this device only')); nav(dayUrl(where.date), { replace: true }); };
  const issue = shots.find((s) => s.p.quality.issue)?.p.quality.issue; const blocked = !account ? 'guest' : !features.ai ? 'off' : null; const drop = (i: number) => setShots((l) => l.filter((_, k) => k !== i));
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void take(f, null); };

  return <Page title={mode === 'barcode' ? t('סריקת ברקוד', 'Scan a barcode') : label ? t('צילום תווית', 'Photograph a label') : t('צילום מנה', 'Photograph a meal')} back={dayUrl(date)}>
    {state !== 'sending' && !shots.length && <Seg label={t('מה סורקים', 'What to scan')} value={mode} onChange={(m) => { setMode(m); setProblem(null); }} options={[['plate', t('מנה', 'Meal')], ['label', t('תווית', 'Label')], ['barcode', t('ברקוד', 'Barcode')]]} />}
    {mode === 'barcode' ? <BarcodeScan date={date} slot={slot} back={dayUrl(date)} />
    : blocked ? <div className="empty"><Camera size={34} className="acc" aria-hidden /><h2>{blocked === 'guest' ? t('ניתוח תמונות דורש חשבון', 'Photo analysis needs an account') : t('ניתוח תמונות לא פעיל בשרת הזה', 'Photo analysis is not set up on this server')}</h2><p>{t('חיפוש, ברקוד והזנה מתווית עובדים גם בלעדיו.', 'Search, barcodes and label entry work without it.')}</p>{blocked === 'guest' && <Link className="btn primary" to="/login">{t('כניסה לחשבון', 'Sign in')}</Link>}{label ? <button className="btn" onClick={() => setForm(true)}>{t('מילוי מהתווית', 'Fill in from the label')}</button> : <Link className="btn" to={manual}>{t('הזנה ידנית', 'Enter by hand')}</Link>}</div>
    : state === 'sending' ? <div className="n-wait" role="status"><div className="n-shots">{shots.map((s) => <div key={s.url} className="n-photo"><img src={s.url} alt="" /></div>)}</div><div className="typing" aria-hidden><i /><i /><i /></div><p className="b">{label ? t('קורא את התווית…', 'Reading the label…') : t('מזהה מה בצלחת…', 'Working out what is on the plate…')}</p><p className="sub">{t('זה יכול לקחת עד דקה. שום דבר לא נכנס ליומן בלי אישור.', 'This can take up to a minute. Nothing is logged without your approval.')}</p><button className="btn" onClick={() => { stop.current?.abort(); setState('idle'); }}>{t('ביטול', 'Cancel')}</button></div>
    : <>
      {problem && <div className="note" role="alert"><p className="b">{problem.title}</p><p className="sub">{problem.body}</p><div className="row wrap">{problem.keep && shots.length > 0 && <button className="btn small" onClick={() => void keep()}>{t('שמירה במכשיר', 'Keep on this device')}</button>}{label ? <button className="btn small" onClick={() => setForm(true)}>{t('הזנה ידנית', 'Enter by hand')}</button> : <Link className="btn small" to={manual}>{t('הזנה ידנית', 'Enter by hand')}</Link>}</div></div>}
      {!shots.length ? <div className="stack"><button className="btn primary block" disabled={state === 'preparing'} onClick={() => camera.current?.click()}><Camera size={20} />{state === 'preparing' ? t('מכין את התמונה…', 'Preparing the photo…') : t('צילום', 'Take a photo')}</button><button className="btn block" disabled={state === 'preparing'} onClick={() => gallery.current?.click()}><Images size={20} />{t('בחירה מהגלריה', 'Choose from gallery')}</button><p className="sub n-mid">{label ? t('טבלת הערכים כולה, ישרה וקריאה.', 'The whole nutrition table, straight and readable.') : t('כל הצלחת בפריים, באור טוב. מזלג או כף לידה עוזרים להעריך גודל.', 'The whole plate in good light. A fork or spoon beside it helps judge size.')}</p>{label && <button className="link n-self" onClick={() => setForm(true)}>{t('להקליד במקום לצלם', 'Type it instead')}</button>}</div>
      : <><div className="n-shots">{shots.map((s, i) => <div key={s.url} className="n-photo"><img src={s.url} alt={t(`תמונה ${i + 1}`, `Photo ${i + 1}`)} /><button className="icon-btn" aria-label={t(`הסרת תמונה ${i + 1}`, `Remove photo ${i + 1}`)} onClick={() => drop(i)}><Trash2 size={19} /></button><button className="icon-btn" style={{ top: 62 }} aria-label={t(`חיתוך תמונה ${i + 1}`, `Crop photo ${i + 1}`)} onClick={() => setCrop(i)}><CropIcon size={19} /></button></div>)}</div>
        {issue && !problem && <div className="note" role="status"><p className="b">{issue === 'blur' ? t('התמונה נראית מטושטשת', 'The photo looks blurred') : issue === 'dark' ? t('התמונה חשוכה', 'The photo is dark') : t('התמונה בהירה מדי', 'The photo is overexposed')}</p><p className="sub">{t('צילום חוזר ייתן תוצאה טובה יותר. אפשר גם להמשיך כך.', 'Taking it again will give a better result. You can also continue as is.')}</p><button className="link" onClick={() => { drop(shots.findIndex((s) => s.p.quality.issue)); camera.current?.click(); }}>{t('צילום מחדש', 'Retake')}</button></div>}
        {shots.length === 1 && <button className="link n-self" disabled={state === 'preparing'} onClick={() => camera.current?.click()}><Camera size={18} />{label ? t('עוד צד של האריזה', 'Another side of the package') : t('זווית נוספת של אותה צלחת', 'Another angle of the same plate')}</button>}
        {!label && <input className="input" maxLength={300} aria-label={t('הערה לניתוח', 'Note for the analysis')} placeholder={t('משהו שלא רואים? למשל: מטוגן בכף שמן', 'Something not visible? e.g. fried in oil')} value={hint} onChange={(e) => setHint(e.target.value)} />}
        {left !== null && left <= 3 && <p className="cap center">{left === 0 ? t('מכסת הניתוחים להיום נוצלה. היא מתחדשת בחצות לפי שעון UTC.', 'Today’s analyses are used up. They renew at midnight UTC.') : left === 1 ? t('נשאר ניתוח אחד היום', 'One analysis left today') : t(`נשארו ${left} ניתוחים היום`, `${left} analyses left today`)}</p>}<div className="n-dock"><button className="btn primary block" disabled={state === 'preparing'} onClick={go}>{t('ניתוח התמונה', 'Analyse')}</button></div></>}</>}
    <input ref={camera} data-testid="camera" type="file" accept="image/*" capture="environment" hidden onChange={pick} /><input ref={gallery} data-testid="gallery" type="file" accept="image/*,.heic,.heif" hidden onChange={pick} />
    <ConsentSheet kind="photo" open={ask} onClose={() => setAsk(false)} onAgree={() => { setAsk(false); void send(); }} /><CropSheet blob={crop === null ? null : shots[crop]?.p.blob ?? null} onClose={() => setCrop(null)} onCrop={(c) => { const i = crop!; setCrop(null); void take(shots[i]!.p.blob, i, c); }} />
    <FoodForm open={form} start={{ barcode: code }} onClose={() => setForm(false)} onSaved={(f) => { setForm(false); setFood(f); }} /><FoodSheet food={food} slot={slot} onClose={() => setFood(null)} onAdd={async (i, s) => { await remember(food!); const id = await logItems([i], { date, slot: s }); toast(t(`${i.name}: נוסף ל${tl(SLOT[s])}`, `${i.name}: added to ${tl(SLOT[s]).toLowerCase()}`), () => undoLog(id)); nav(dayUrl(date), { replace: true }); }} />
  </Page>;
}

/* ----------------------------------------------------------------- review */
function labelStart(l: ScanLabel, code: string | null): FormStart {
  const v = l.per_basis; const label: LabelValues = { basis: l.basis, servingSize: l.serving_size, servingUnit: 'g', energyUnit: 'kcal', energy: v.kcal === null ? null : Math.round(v.kcal * 10) / 10, protein: v.protein, carbs: v.carbs, fat: v.fat, fiber: v.fiber, ...(v.micros ? { micros: v.micros } : {}) };
  return { name: l.name ?? '', barcode: l.barcode ?? code, label, fromPhoto: true, servings: l.basis !== 'serving' && l.serving_size ? [{ name: t('מנה', 'serving'), g: l.serving_size }] : [] };
}
function Reading({ id }: { id: string }) {
  const row = useLiveQuery(async () => (await get('scan', id)) ?? null, [id]); const foods = useFoods(); const r = useMemo(() => { const p = MealScanResult.safeParse(row?.reading); return p.success ? p.data : null; }, [row?.reading]);
  if (row === undefined) return <main className="page" aria-busy="true" />; if (row === null || row.status !== 'needs_review' || (!r && !row.items.length)) return <Navigate to={row ? dayUrl(row.date) : '/nutrition'} replace />;
  if (r?.label && !r.items.length) return <LabelReview row={row} label={r.label} />;
  if (!foods.table && !foods.failed) return <main className="page" aria-busy="true" />;
  return <PlateReview row={row} r={r} foods={foods} />;
}
function Photos({ id }: { id: string }) { const [urls, setUrls] = useState<string[]>([]); useEffect(() => { const l = (seen.get(id)?.images ?? []).map((b) => URL.createObjectURL(b)); setUrls(l); return () => l.forEach((u) => URL.revokeObjectURL(u)); }, [id]); return urls.length ? <div className="n-shots">{urls.map((u) => <div key={u} className="n-photo n-thumb"><img src={u} alt={t('התמונה שנותחה', 'The analysed photo')} /></div>)}</div> : null; }

function PlateReview({ row, r, foods }: { row: WithId<ScanRow>; r: MealScanResult | null; foods: ReturnType<typeof useFoods> }) {
  const nav = useNavigate(); const hide = useHide(); const he = getLang() === 'he'; const { profile, prefs } = useApp(); const here = useWhere(); const [info] = useState(() => seen.get(row.id)); const [slot, setSlot] = useState<Slot>(info?.slot ?? here.slot); const [first] = useState(() => (r ? draftFromScan(r, foods.index, getLang(), info?.images.length ?? 1) : draftFromItems(row.items)));
  const [draft, setDraft] = useState<Draft>(first); const [values, setValues] = useState(false); const [saving, setSaving] = useState(false); const [rest, setRest] = useState<ReturnType<typeof leftovers> | null>(null); const [checking, setChecking] = useState(false); const [ask, setAsk] = useState<Blob | null>(null); const after = useRef<HTMLInputElement>(null); const stop = useRef<AbortController | null>(null);
  const scans = useAll('scan'); const habits = useMemo(() => habitsOf(scans ?? []), [scans]); const day = useLiveQuery(async () => sum((await byA('meal', row.date)).flatMap((m) => m.items.map((i) => i.macros))), [row.date]); const targets = useAll('nutritionTarget'); const target = targets && activeTarget(targets, profile, now(), row.date)?.macros;
  useEffect(() => { let on = true; void Promise.all(first.items.map(async (i) => [i.id, i.food && (await complete(i.food))] as const)).then((l) => { if (on) setDraft((d) => l.reduce((x, [k, f]) => change(x, k, (i) => (f && i.food?.id === f.id ? { ...i, food: f } : i)), d)); }); return () => { on = false; stop.current?.abort(); }; }, [first]);
  const s = totals(draft); const items = toMealItems(draft); const open = unresolved(draft).length; const wide = Math.round(s.high) - Math.round(s.low) > 1; const known = (id: string) => foods.table?.byId.get(id)?.ref ?? null; const questions = (r?.questions ?? []).filter((x) => !x.item_id || draft.items.some((i) => i.id === x.item_id && !i.removed));
  const compare = async (b: Blob) => { const c = new AbortController(); stop.current = c; setChecking(true); try { const p = await prepare(b); const x = await analyse([p.blob], { hint: 'Leftovers after the meal', signal: c.signal }); if (x.status === 'unusable') toast(t('אי אפשר לקרוא את תמונת השאריות', 'The leftovers photo cannot be read')); else setRest(leftovers(draft, x)); } catch (e) { if (!(e instanceof ScanError && e.kind === 'cancelled')) toast(t('הניתוח לא הצליח. אפשר לסמן ידנית כמה נאכל', 'The analysis did not work. You can set how much was eaten by hand')); } finally { setChecking(false); } };
  const save = async () => { if (saving) return; setSaving(true); try { await confirmScan(row, first, draft, slot, row.date); seen.delete(row.id); toast(t(`נוסף ל${tl(SLOT[slot])}`, `Added to ${tl(SLOT[slot]).toLowerCase()}`), () => undoScan(row.id)); nav(dayUrl(row.date), { replace: true }); } catch { setSaving(false); toast(t('השמירה לא הצליחה', 'Saving did not work')); } };
  const next = day && sum([day, s.macros]);
  return <Page title={t('לבדוק ולאשר', 'Check and add')} back={dayUrl(row.date)}>
    <Photos id={row.id} />
    <div className="stack"><div className="n-result" data-testid="total">{hide ? <p className="n-huge"><Num>{gram(s.macros.protein)}</Num><small> {t('ג׳ חלבון', 'g protein')}</small></p> : <><p className="n-huge"><Num>{num(s.macros.kcal)}</Num><small> {t('קק״ל', 'kcal')}</small></p>{wide && <p className="sub">{t('טווח סביר', 'Likely range')} <Num className="b">{num(s.low)}–{num(s.high)}</Num></p>}</>}</div>
    <MacroRow m={s.macros} /></div>
    {questions.map((x) => <div key={x.id} className="stack-s"><p className="b">{he ? x.text_he : x.text_en}</p><div className="chips" role="group" aria-label={he ? x.text_he : x.text_en}>{x.options.map((o) => { const a = draft.answers[x.id]; return <button key={o.id} className="chip" aria-pressed={a === o.id} disabled={a !== undefined && a !== o.id && a !== 'unknown'} onClick={() => a !== o.id && setDraft(answer(draft, x, o.id, foods.index, known('moh-82104000'), known('moh-43103108')))}>{he ? o.label_he : o.label_en}</button>; })}</div></div>)}
    <Section title={t('מה בצלחת', 'On the plate')}><DraftList draft={draft} setDraft={setDraft} foods={foods} habits={habits} /></Section>
    {wide && !hide && <p className="cap" style={{ paddingInline: 4 }}>{t('הטווח מחושב מהכמות הנמוכה והגבוהה של כל פריט', 'The range uses the low and high amount of each item')}{s.fatAllowance > 0 && t(`, ובקצה העליון גם כף שמן (${SPOON_OIL_G} ג׳) ל${s.fatAllowance === 1 ? 'פריט אחד' : `-${s.fatAllowance} פריטים`} שהשומן בו לא נראה`, `, and at the top one tablespoon of oil (${SPOON_OIL_G} g) for ${s.fatAllowance} item${s.fatAllowance > 1 ? 's' : ''} whose fat cannot be seen`)}. {t('הוא לא מכסה זיהוי שגוי. אי אפשר לזהות אלרגנים מתמונה.', 'It does not cover a wrong identification. Allergens cannot be recognised from a photo.')}</p>}
    <div className="row wrap between"><button className="link" onClick={() => setValues(true)}>{t('כל הערכים', 'All values')}</button>{checking ? <button className="link" onClick={() => stop.current?.abort()}>{t('מנתח שאריות… ביטול', 'Analysing leftovers… cancel')}</button> : <button className="link" onClick={() => after.current?.click()}><Camera size={17} />{t('צילום שאריות', 'Photograph leftovers')}</button>}</div>
    <input ref={after} type="file" accept="image/*" capture="environment" hidden data-testid="leftovers" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { if (prefs.photoConsent) void compare(f); else setAsk(f); } }} />
    <div className="stack">{next && <p className="sub n-mid" data-testid="effect">{t('היום אחרי ההוספה', 'The day after adding')}: {!hide && <><span className="b">{num(next.kcal)}</span>{target ? ` ${t('מתוך', 'of')} ${num(target.kcal)}` : ''} {t('קק״ל', 'kcal')} · </>}{t('חלבון', 'protein')} <span className="b">{num(next.protein)}</span>{target ? ` ${t('מתוך', 'of')} ${num(target.protein)}` : ''} {t('ג׳', 'g')}</p>}
    <Seg label={t('ארוחה', 'Meal')} value={slot} onChange={setSlot} options={MEAL_SLOTS.map((x) => [x, tl(SLOT[x])])} />
    {open > 0 && <p className="sub n-mid" role="status">{t(`${open === 1 ? 'פריט אחד צריך' : `${open} פריטים צריכים`} השלמה לפני ההוספה.`, `${open} item${open > 1 ? 's need' : ' needs'} a detail before adding.`)}</p>}</div><button className="btn primary block n-dock" disabled={!items.length || open > 0 || saving} onClick={() => void save()}>{t('הוספה ליומן', 'Add to diary')}</button><button className="link danger n-self" onClick={() => { void discardScan(row.id); seen.delete(row.id); nav(dayUrl(row.date), { replace: true }); }}>{t('ביטול הסריקה', 'Discard this scan')}</button>
    <NutrientSheet open={values} onClose={() => setValues(false)} items={items} title={t('כל הערכים', 'All values')} /><ConsentSheet kind="photo" open={!!ask} onClose={() => setAsk(null)} onAgree={() => { const b = ask!; setAsk(null); void compare(b); }} />
    <Sheet open={!!rest} onClose={() => setRest(null)} title={t('כמה נאכל?', 'How much was eaten?')}><p className="sub">{t('הצעה לפי תמונת השאריות. אפשר לתקן בכל פריט אחר כך.', 'A suggestion from the leftovers photo. Each item can be corrected afterwards.')}</p><div className="list">{rest?.map((x) => <div key={x.id}><span className="grow">{x.name}</span><Num>{Math.round(x.fraction * 100)}%</Num></div>)}</div><button className="btn primary block" onClick={() => { setDraft(rest!.reduce((d, x) => change(d, x.id, (i) => ({ ...i, fraction: x.fraction })), draft)); setRest(null); }}>{t('עדכון הכמויות', 'Use these')}</button><button className="btn block" onClick={() => setRest(null)}>{t('בלי שינוי', 'Leave as is')}</button></Sheet>
  </Page>;
}

function LabelReview({ row, label }: { row: WithId<ScanRow>; label: ScanLabel }) {
  const nav = useNavigate(); const { slot } = useWhere(); const [info] = useState(() => seen.get(row.id)); const [food, setFood] = useState<FoodRef | null>(null); const start = useMemo(() => labelStart(label, info?.code ?? null), [label, info]); const leave = () => { void discardScan(row.id); seen.delete(row.id); nav(dayUrl(row.date), { replace: true }); };
  return <Page title={t('צילום תווית', 'Photograph a label')} back={dayUrl(row.date)}><Photos id={row.id} />
    <FoodForm open={!food} start={start} onClose={leave} onSaved={setFood} />
    <FoodSheet food={food} slot={info?.slot ?? slot} onClose={leave} onAdd={async (i, s) => { await remember(food!); await confirmItems(row, [i], [], s, row.date); seen.delete(row.id); toast(t(`${i.name}: נוסף ל${tl(SLOT[s])}`, `${i.name}: added to ${tl(SLOT[s]).toLowerCase()}`), () => undoScan(row.id)); nav(dayUrl(row.date), { replace: true }); }} /></Page>;
}
