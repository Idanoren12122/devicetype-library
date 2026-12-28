import { Fragment, lazy, type ReactNode, Suspense, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpLeft, ArrowUpRight, BookOpen, Check, Undo2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { SetLog, WithId } from '../../shared/model';
import { REFS } from '../../shared/content/refs';
import { sum } from '../../shared/engine/nutrition';
import { useOne } from '../lib/app';
import { type Row, deleteSet, restoreSet } from '../lib/training';
import { getLang, num, t } from '../lib/i18n';
import { RecCard, SourceList } from '../screens/Recommendations';
import { Num, Sheet, toast } from '../ui/kit';
import type { Chip } from './brain';
import { approveDraft, discardDraft, draftGaps, draftItems } from './food';
import { getOp, toggleOp } from './ops';
import type { Env } from './state';

const EditSet = lazy(() => import('../screens/Workout').then((m) => ({ default: m.EditSet })));
/** Numbers and ranges keep their direction inside Hebrew. The hyphen of a prefix ("ב-35") is not a minus. */
const NUMS = /((?:(?<!\p{L})[+−-])?\d(?:[\d.,:]*\d)?(?:\s?[–×/]\s?\d(?:[\d.,:]*\d)?)*%?)/gu;
const inline = (s: string): ReactNode => s.split(/\*\*(.+?)\*\*/g).map((x, i) => { const y = x.split(NUMS).map((p, k) => (k % 2 ? <bdi key={k} dir="ltr" className="n">{p}</bdi> : p)); return i % 2 ? <strong key={i}>{y}</strong> : <Fragment key={i}>{y}</Fragment>; });
export const Text = ({ children }: { children: string }) => <>{children.split('\n').map((l, i) => (l ? <p key={i} dir="auto" className={/^(?:•|\d+\.) /.test(l) ? 'li' : undefined}>{inline(l)}</p> : null))}</>;

const undoText = () => ({ ok: '', changed: t('הרשומה השתנתה מאז, אז היא נשארה כמו שהיא.', 'That record changed since, so it was left as is.'), has_sets: t('כבר נרשמו סטים אחרי זה, אז זה נשאר.', 'Sets were logged after this, so it stays.'), missing: t('אי אפשר לבטל את זה מהמכשיר הזה.', 'This can’t be undone from this device.') });
export const flip = async (id: string, undone: boolean) => { const r = await toggleOp(id, undone); if (r !== 'ok') toast(undoText()[r]); return r === 'ok'; };
function OpChip({ c }: { c: Chip }) {
  const [open, setOpen] = useState(false), [edit, setEdit] = useState<WithId<SetLog> | null>(null); const op = useLiveQuery(() => getOp(c.ref), [c.ref]); const ids = op?.items.filter((i) => i.type === 'set' && i.after).map((i) => i.id) ?? []; const set = useOne('set', ids.length === 1 ? ids[0] : undefined);
  const act = async (undone: boolean) => { setOpen(false); if (await flip(c.ref, undone)) toast(undone ? t('בוטל', 'Undone') : t('הוחזר', 'Restored'), () => flip(c.ref, !undone)); };
  return <><button className={`rcpt${op?.undone ? ' off' : ''}`} onClick={() => setOpen(true)}>{op?.undone ? <Undo2 size={15} aria-hidden /> : <Check size={15} strokeWidth={2.6} aria-hidden />}<span>{inline(c.label)}</span>{op?.undone && <span className="sr">{t('בוטל', 'Undone')}</span>}</button>
    <Sheet open={open} onClose={() => setOpen(false)} title={op?.undone ? t('בוטל', 'Undone') : t('נרשם', 'Recorded')}><div className="talk"><Text>{op?.label ?? c.label}</Text></div>
      {!op ? <p className="sub">{t('הפעולה נעשתה במכשיר אחר. אפשר לערוך את הרשומה במסך שלה.', 'This was done on another device. Edit the record on its own screen.')}</p> : op.undone ? <button className="btn primary block" onClick={() => void act(false)}>{t('להחזיר', 'Restore')}</button> : <>{set && <button className="btn primary block" onClick={() => { setOpen(false); setEdit(set); }}>{t('לערוך', 'Edit')}</button>}<button className="btn block" onClick={() => void act(true)}>{t('לבטל את הפעולה', 'Undo this')}</button></>}</Sheet>
    {edit && <Suspense><EditSet s={edit as Row} step={2.5} onClose={() => setEdit(null)} onDelete={() => { const s = edit as Row; setEdit(null); void deleteSet(s.id).then(() => toast(t('הסט נמחק', 'Set deleted'), () => restoreSet(s))); }} /></Suspense>}</>;
}
function SourceChip({ c }: { c: Chip }) { const [open, setOpen] = useState(false); const key = c.ref.startsWith('refs:') ? (c.ref.slice(5) as keyof typeof REFS) : null; const ids = key ? (REFS[key] ?? []) : [c.ref]; return <><button className="quiet" onClick={() => setOpen(true)}><BookOpen size={15} aria-hidden /><bdi>{c.label}</bdi></button><Sheet open={open} onClose={() => setOpen(false)} title={t('מקורות', 'Sources')}><SourceList ids={ids} /></Sheet></>; }

function Rec({ id }: { id: string }) {
  const r = useOne('recommendation', id); const a = r?.action; const p = useOne('program', a?.type === 'replace_program' ? a.programId : undefined); if (!r) return null; const stale = r.status === 'open' && a?.type === 'replace_program' && !!p && p.revision !== r.baseline?.revision;
  if (stale) return <div className="draft"><p className="b">{r.title[getLang()]}</p><p className="sub">{t('התוכנית השתנתה מאז ההצעה, ולכן אי אפשר להחיל אותה. אפשר לבקש הצעה חדשה.', 'The program changed after this proposal, so it can’t be applied. Ask for a new one.')}</p></div>;
  return <div className="draft"><RecCard r={r} />{r.status !== 'open' && <p className="cap">{{ accepted: t('אושר', 'Accepted'), dismissed: t('נדחה', 'Dismissed'), undone: t('בוטל', 'Undone') }[r.status]}</p>}</div>;
}
/** The meal waits here. Only the approve button writes to the diary. */
function DraftCard({ id, env }: { id: string; env: Env }) {
  const s = useOne('scan', id); const items = useLiveQuery(async () => (s ? draftItems(s) : []), [s]); const gaps = useLiveQuery(async () => (s ? draftGaps(s) : []), [s]); const nav = useNavigate(); const [busy, setBusy] = useState(false); if (!s || !items) return null; const m = sum(items.map((i) => i.macros)); const hide = env.prefs.hideCalories; const wait = s.status === 'needs_review';
  const save = async () => { setBusy(true); try { const { op } = await approveDraft(id); toast(t('נוסף ליומן', 'Added to the diary'), op ? () => flip(op, true) : undefined); } catch { toast(t('זה לא נשמר. אפשר לנסות שוב.', 'That was not saved. Try again.')); } finally { setBusy(false); } };
  return <section className="draft" aria-label={t('ארוחה לאישור', 'Meal to approve')}><div className="row between">{hide ? <p className="fig"><Num>{num(Math.round(m.protein))}</Num><small>{t('ג׳ חלבון', 'g protein')}</small></p> : <p className="fig"><Num>{num(Math.round(m.kcal))}</Num><small>{t('קק״ל', 'kcal')}</small></p>}{!hide && <span className="sub"><Num>{Math.round(m.protein)}</Num> {t('ג׳ חלבון', 'g protein')}</span>}</div>
    <ul>{items.map((i, k) => <li key={k} className={i.fraction ? undefined : 'gone'}><span className="grow"><bdi>{i.name}</bdi></span><span className="sub">{i.fraction === 0 ? t('לא נאכל', 'not eaten') : <><Num>{num(Math.round((i.grams ?? 0) * i.fraction))}</Num> {i.unit === 'ml' ? t('מ״ל', 'ml') : t('ג׳', 'g')}</>}</span></li>)}</ul>
    {items.some((i) => i.estimated) && <p className="cap">{t('חלק מהערכים משוערים.', 'Some values are estimates.')}</p>}
    {wait && !!gaps?.length && <p className="sub">{t(`חסרים פרטים, ולכן לא נספר: ${gaps.join(', ')}.`, `Not counted, details missing: ${gaps.join(', ')}.`)} <button className="link" onClick={() => nav(`/nutrition/scan/${id}`)}>{t('להשלים', 'Complete')}</button></p>}
    {wait ? <div className="row"><button className="btn primary grow" disabled={busy || !items.some((i) => i.fraction > 0)} onClick={() => void save()}>{t('לאשר ליומן', 'Add to diary')}</button><button className="btn" onClick={() => void discardDraft(id).then(({ op }) => toast(t('הטיוטה נמחקה', 'Draft discarded'), () => flip(op.id, true)))}>{t('למחוק', 'Discard')}</button></div> : <p className="sub">{s.status === 'confirmed' ? t('נמצאת ביומן.', 'In the diary.') : t('הטיוטה נמחקה.', 'Draft discarded.')}</p>}</section>;
}

export function Chips({ chips, env, aiReady, onAi }: { chips: Chip[]; env: Env; aiReady: boolean; onAi: (ref: string) => void }) {
  const nav = useNavigate(); const small = chips.filter((c) => c.kind === 'op' || c.kind === 'go' || c.kind === 'src' || (c.kind === 'ai' && (aiReady || c.ref))); const Go = getLang() === 'he' ? ArrowUpLeft : ArrowUpRight;
  return <>{chips.filter((c) => c.kind === 'scan').map((c) => <DraftCard key={c.ref} id={c.ref} env={env} />)}{chips.filter((c) => c.kind === 'rec').map((c) => <Rec key={c.ref} id={c.ref} />)}
    {small.length > 0 && <div className="recs">{small.map((c) => (c.kind === 'op' ? <OpChip key={`o${c.ref}`} c={c} /> : c.kind === 'src' ? <SourceChip key={`s${c.ref}`} c={c} /> : <button key={`g${c.ref}${c.label}`} className="quiet" onClick={() => (c.kind === 'ai' ? onAi(c.ref) : nav(c.ref))}>{c.label}{c.kind === 'go' && <Go size={15} aria-hidden />}</button>))}</div>}</>;
}
