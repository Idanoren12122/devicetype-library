import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Copy, LoaderCircle, Plus, Share2 } from 'lucide-react';
import type { Program, SharedProgram, WithId } from '../../../shared/model';
import { localName } from '../../../shared/engine/planner';
import { useAll, useApp } from '../../lib/app';
import { ApiError, api } from '../../lib/api';
import { fmtDate, getLang, t } from '../../lib/i18n';
import { uid } from '../../lib/training';
import { Confirm, Field, Page, Section, Seg, Sheet, toast } from '../../ui/kit';
import { errText } from './errors';
import { ProgramView } from './ProgramView';
import { toShared } from './share';
import './account.css';

interface Invite { code: string; uses: number; maxUses: number; expiresAt: number }
interface ShareRow { code: string; name: string; createdAt: number }
const url = (kind: 'i' | 's', code: string) => `${location.origin}/${kind}/${code}`;
const copy = async (x: string) => { try { await navigator.clipboard.writeText(x); toast(t('הקישור הועתק', 'Link copied')); } catch { toast(t('ההעתקה נחסמה. אפשר לסמן את הקישור ולהעתיק', 'Copying was blocked. Select the link and copy it')); } };
const send = async (link: string, text: string) => { if (navigator.share) try { await navigator.share({ title: t('מיתר', 'Meitar'), text, url: link }); return; } catch (e) { if ((e as DOMException).name === 'AbortError') return; } await copy(link); };
const LinkBox = ({ link, text }: { link: string; text: string }) => <div className="link-box"><bdi dir="ltr">{link.replace(/^https?:\/\//, '')}</bdi><button className="icon-btn" aria-label={t('העתקת הקישור', 'Copy link')} onClick={() => void copy(link)}><Copy size={18} /></button><button className="icon-btn" aria-label={t('שליחת הקישור', 'Send link')} onClick={() => void send(link, text)}><Share2 size={18} /></button></div>;

export default function Friends() {
  const { account } = useApp(); const programs = useAll('program'); const [inv, setInv] = useState<Invite[] | null>(null); const [shares, setShares] = useState<ShareRow[] | null>(null); const [err, setErr] = useState<string | null>(null); const [make, setMake] = useState(false); const [share, setShare] = useState<WithId<Program> | null>(null); const [stop, setStop] = useState<{ kind: 'invites' | 'shares'; code: string } | null>(null);
  const load = useCallback(async () => { if (!account) return; setErr(null); try { const [a, b] = await Promise.all([api<{ invites: Invite[] }>('/invites'), api<{ shares: ShareRow[] }>('/shares')]); setInv(a.invites); setShares(b.shares); } catch (e) { setErr(errText(e)); } }, [account]);
  useEffect(() => { void load(); addEventListener('online', load); return () => removeEventListener('online', load); }, [load]);
  // "Share" in a program's menu lands here with the sheet already open.
  const [q, setQ] = useSearchParams(); const asked = q.get('share'); useEffect(() => { const p = asked && account ? programs?.find((x) => x.id === asked) : null; if (p) { setShare(p); setQ({}, { replace: true }); } }, [asked, account, programs, setQ]);
  const revoke = async () => { if (!stop) return; try { await api(`/${stop.kind}/${stop.code}`, { method: 'DELETE' }); toast(stop.kind === 'invites' ? t('ההזמנה בוטלה', 'Invitation cancelled') : t('הקישור בוטל', 'Link revoked')); } catch (e) { if (!(e instanceof ApiError && e.status === 404)) toast(errText(e)); } await load(); };
  const title = t('חברים ושיתוף', 'Friends and sharing'); const lang = getLang();
  if (!account) return <Page title={title} back="/settings"><div className="card stack"><h2>{t('כדי לשתף צריך חשבון', 'Sharing needs an account')}</h2><p className="sub">{t('הקישור נשמר בשרת, וצריך להיות לו בעלים שיכול לבטל אותו. קישורים שקיבלת מחברים נפתחים גם בלי חשבון.', 'A link lives on the server and needs an owner who can revoke it. Links you receive open without an account.')}</p><Link className="btn primary block" to="/register">{t('יצירת חשבון', 'Create an account')}</Link><Link className="btn block" to="/login">{t('יש לי חשבון', 'I have an account')}</Link></div></Page>;
  const now = Date.now(); const open = inv?.filter((i) => i.uses < i.maxUses && i.expiresAt > now);
  return <Page title={title} back="/settings">
    {err && <div className="note danger row between" role="alert"><span>{err}</span><button className="link" onClick={() => void load()}>{t('לנסות שוב', 'Retry')}</button></div>}
    <Section title={t('להזמין חבר', 'Invite a friend')}><p className="sub hint">{t('לכל חבר חשבון משלו. אף אחד לא רואה נתונים של אחרים.', 'Everyone gets their own account. Nobody sees anyone else’s data.')}</p>
      {open?.map((i) => <div key={i.code} className="card stack"><LinkBox link={url('i', i.code)} text={t('הזמנה למיתר, יומן האימונים שלי', 'An invitation to Meitar, my training log')} /><div className="row between"><span className="cap">{t(i.maxUses === 1 ? 'לחבר אחד' : `${i.uses} מתוך ${i.maxUses} נוצלו`, i.maxUses === 1 ? 'For one person' : `${i.uses} of ${i.maxUses} used`)} · {t('בתוקף עד', 'valid until')} {fmtDate(i.expiresAt)}</span><button className="link danger" onClick={() => setStop({ kind: 'invites', code: i.code })}>{t('ביטול', 'Cancel it')}</button></div></div>)}
      <button className={`btn block${open?.length ? '' : ' primary'}`} disabled={!inv} onClick={() => setMake(true)}>{!inv && !err ? <LoaderCircle size={18} className="spin" aria-label={t('טוען', 'Loading')} /> : <Plus size={20} aria-hidden />}{t('קישור הזמנה חדש', 'New invitation link')}</button></Section>
    <Section title={t('לשתף תוכנית', 'Share a program')}>{programs?.length ? <div className="list">{programs.map((p) => <button key={p.id} onClick={() => setShare(p)}><span className="grow">{localName(p.name, lang)}<span className="cap" style={{ display: 'block' }}>{t(`${p.days.length} ימי אימון`, `${p.days.length} days`)}</span></span><Share2 size={18} className="acc" aria-hidden /></button>)}</div> : <p className="empty">{t('עוד אין תוכנית לשתף.', 'No program to share yet.')} <Link className="txt" to="/training">{t('לתוכניות', 'Go to programs')}</Link></p>}</Section>
    {!!shares?.length && <Section title={t('קישורים פעילים', 'Active links')}>{shares.map((s) => <div key={s.code} className="card stack"><div className="row between"><span className="b">{localName(s.name, lang)}</span><span className="cap">{fmtDate(s.createdAt)}</span></div><LinkBox link={url('s', s.code)} text={localName(s.name, lang)} /><button className="link danger" style={{ justifySelf: 'start' }} onClick={() => setStop({ kind: 'shares', code: s.code })}>{t('ביטול הקישור', 'Revoke link')}</button></div>)}</Section>}
    {make && <NewInvite onClose={() => setMake(false)} onMade={(i) => { setMake(false); setInv([i, ...(inv ?? [])]); void copy(url('i', i.code)); }} />}
    {share && <ShareProgram program={share} onClose={() => setShare(null)} onShared={async (code, name) => { setShare(null); setShares([{ code, name, createdAt: Date.now() }, ...(shares ?? [])]); await send(url('s', code), localName(name, lang)); }} />}
    <Confirm open={!!stop} onClose={() => setStop(null)} title={stop?.kind === 'invites' ? t('לבטל את ההזמנה?', 'Cancel this invitation?') : t('לבטל את הקישור?', 'Revoke this link?')} body={stop?.kind === 'invites' ? t('הקישור יפסיק לעבוד מייד. מי שכבר נרשם נשאר.', 'The link stops working right away. Anyone who already joined stays.') : t('הקישור יפסיק לעבוד מייד. מי שכבר העתיק את התוכנית ימשיך להשתמש בעותק שלו.', 'The link stops working right away. Anyone who copied the program keeps their copy.')} action={t('ביטול הקישור', 'Revoke')} danger onConfirm={() => void revoke()} />
  </Page>;
}
function NewInvite({ onClose, onMade }: { onClose: () => void; onMade: (i: Invite) => void }) {
  const [uses, setUses] = useState(1); const [days, setDays] = useState(14); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const go = async () => { setBusy(true); setErr(null); try { onMade(await api<Invite>('/invites', { body: { maxUses: uses, days } })); } catch (e) { setErr(errText(e)); setBusy(false); } };
  return <Sheet open onClose={onClose} title={t('קישור הזמנה חדש', 'New invitation link')}><div className="stack-s"><span className="b">{t('לכמה אנשים?', 'For how many people?')}</span><Seg label={t('כמה אנשים', 'How many people')} value={uses} onChange={setUses} options={[1, 3, 5, 10].map((n) => [n, String(n)])} /></div><div className="stack-s"><span className="b">{t('לכמה זמן?', 'For how long?')}</span><Seg label={t('תוקף', 'Valid for')} value={days} onChange={setDays} options={[[3, t('3 ימים', '3 days')], [14, t('שבועיים', '2 weeks')], [30, t('חודש', 'A month')]]} /></div>{err && <p className="cap bad" role="alert">{err}</p>}<button className="btn primary block" disabled={busy} onClick={() => void go()}>{t('יצירה והעתקה', 'Create and copy')}</button></Sheet>;
}
function ShareProgram({ program, onClose, onShared }: { program: WithId<Program>; onClose: () => void; onShared: (code: string, name: string) => Promise<void> }) {
  const own = useAll('exercise'); const [name, setName] = useState(program.name); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); if (!own) return null;
  const s: SharedProgram = { ...toShared(program, own, uid), name: name.trim() }; const custom = Object.values(s.exercises);
  const go = async () => { setBusy(true); setErr(null); try { const { code } = await api<{ code: string }>('/shares', { body: s }); await onShared(code, s.name); } catch (e) { setErr(errText(e)); setBusy(false); } };
  return <Sheet open onClose={onClose} title={t('זה מה שישותף', 'This is what gets shared')}><Field label={t('שם התוכנית', 'Program name')}><input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></Field><ProgramView p={s} exact />
    {custom.length > 0 && <div className="stack-s"><h3>{t('תרגילים אישיים שייכללו', 'Custom exercises included')}</h3><div className="list">{custom.map((e, i) => { const more = [...e.aliases, ...e.cues.he, ...e.cues.en, ...e.mistakes.he, ...e.mistakes.en]; return <div key={i}><span className="grow"><bdi>{[...new Set([e.name.he, e.name.en].filter(Boolean))].join(' / ')}</bdi>{more.length > 0 && <span className="cap" style={{ display: 'block' }}>{more.join(' · ')}</span>}</span></div>; })}</div></div>}
    <p className="sub">{t('השמות נשלחים בדיוק כפי שהם כתובים כאן. כדאי לוודא שאין בהם משהו אישי.', 'Names are sent exactly as written here. Check they don’t contain anything personal.')}</p>
    <p className="cap">{t('נכללים: ימים, תרגילים, סטים, חזרות, RIR, מנוחות וחימום. לא נכללים: משקלים, תוצאות, הערות, מכונות, מגבלות וכל נתון אישי. שמך יוצג למי שפותח.', 'Included: days, exercises, sets, reps, RIR, rest and warm-ups. Not included: loads, results, notes, machines, limitations or anything personal. Your name is shown to whoever opens it.')}</p>
    {err && <p className="cap bad" role="alert">{err}</p>}<button className="btn primary block" disabled={busy || !name.trim()} onClick={() => void go()}>{busy ? <LoaderCircle size={18} className="spin" aria-label={t('רגע', 'Working')} /> : t('יצירת קישור', 'Create link')}</button></Sheet>;
}
