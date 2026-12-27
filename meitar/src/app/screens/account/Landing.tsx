import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { LoaderCircle } from 'lucide-react';
import { SharedProgram } from '../../../shared/model';
import { localName } from '../../../shared/engine/planner';
import { useApp } from '../../lib/app';
import { ApiError, api } from '../../lib/api';
import { withoutId, write } from '../../lib/db';
import { getLang, t } from '../../lib/i18n';
import { activateProgram, uid } from '../../lib/training';
import { Mark, Toggle, toast } from '../../ui/kit';
import { errText } from './errors';
import { fitTo } from './fit';
import { FitList } from './FitList';
import { ProgramView } from './ProgramView';
import { invite } from './session';
import { fromShared } from './share';
import type { Profile } from '../../../shared/model';
import './account.css';

const Frame = ({ children, busy }: { children: ReactNode; busy?: boolean }) => <main className="auth" aria-busy={busy}><div className="row between" style={{ minHeight: 44 }}><Link to="/" className="brand" style={{ color: 'inherit' }}><Mark />Meitar</Link></div>{children}</main>;
const Wait = () => <Frame busy><p className="empty"><LoaderCircle className="spin" aria-label={t('טוען', 'Loading')} /></p></Frame>;
const Problem = ({ title, text, retry }: { title: string; text: string; retry?: () => void }) => <Frame><div className="stack"><h1>{title}</h1><p className="sub">{text}</p>{retry && <button className="btn primary block" onClick={retry}>{t('לנסות שוב', 'Try again')}</button>}<Link className="btn block" to="/">{t('לאפליקציה', 'Open the app')}</Link></div></Frame>;

export default function Landing({ kind }: { kind: 'invite' | 'share' }) { const { code = '' } = useParams(); return kind === 'invite' ? <Invited code={code} /> : <Shared code={code} />; }

function Invited({ code }: { code: string }) {
  const { account } = useApp(); const [r, setR] = useState<{ valid: boolean; from: string | null } | string | null>(null);
  const load = useCallback(() => { setR(null); api<{ valid: boolean; from: string | null }>(`/invites/${encodeURIComponent(code)}`).then((x) => { if (x.valid) invite.set(code); setR(x); }).catch((e) => setR(errText(e))); }, [code]); useEffect(load, [load]);
  if (r === null) return <Wait />; if (typeof r === 'string') return <Problem title={t('לא הצלחנו לבדוק את ההזמנה', 'Couldn’t check the invitation')} text={r} retry={load} />;
  if (!r.valid) return <Problem title={t('ההזמנה כבר לא בתוקף', 'This invitation is no longer valid')} text={t('היא בוטלה, נוצלה או פגה. אפשר לבקש קישור חדש ממי ששלח אותה, או להשתמש באפליקציה בלי חשבון.', 'It was cancelled, used or has expired. Ask the sender for a new link, or use the app without an account.')} />;
  if (account) return <Problem title={t('כבר יש לך חשבון', 'You already have an account')} text={t(`מחובר כ-${account.name}. את ההזמנה אפשר להעביר למישהו אחר.`, `Signed in as ${account.name}. The invitation can go to someone else.`)} />;
  return <Frame><div className="stack-s"><h1 style={{ fontSize: '2.2rem' }}>{t(`הזמנה מאת ${r.from}`, `${r.from} invited you`)}</h1><p style={{ color: 'var(--ink-2)' }}>{t('Meitar בונה תוכנית לפי הזמן והציוד שלך, מתעדת כל סט בלחיצה ומסבירה מה לעשות באימון הבא.', 'Meitar builds a program around your time and equipment, logs each set in a tap, and explains what to do next.')}</p></div>
    <div className="stack-s"><Link className="btn primary block" to="/register">{t('יצירת חשבון', 'Create an account')}</Link><Link className="btn block" to="/login">{t('יש לי חשבון', 'I have an account')}</Link></div><p className="cap center">{t('החשבון שלך עצמאי ופרטי. מי שהזמין לא רואה את הנתונים שלך.', 'Your account is independent and private. The person who invited you can’t see your data.')}</p></Frame>;
}

function Shared({ code }: { code: string }) {
  const { profile, library, catalog } = useApp(); const nav = useNavigate(); const [r, setR] = useState<{ program: SharedProgram; from: string } | { error: string; gone: boolean } | null>(null); const [gear, setGear] = useState(true); const [goals, setGoals] = useState(false); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { setR(null); api<{ program: unknown; from: string }>(`/shares/${encodeURIComponent(code)}`).then((x) => { const p = SharedProgram.safeParse(x.program); setR(p.success ? { program: p.data, from: x.from } : { error: t('התוכנית נוצרה בגרסה חדשה יותר. צריך לעדכן את האפליקציה.', 'This program comes from a newer version. Update the app.'), gone: false }); }).catch((e) => setR({ error: errText(e), gone: e instanceof ApiError && e.status === 404 })); }, [code]); useEffect(load, [load]);
  const copy = useMemo(() => (r && 'program' in r ? fromShared(r.program, { kind: 'share', id: code, version: 1 }, library, uid, Date.now()) : null), [r, code, library]);
  const me = profile?.onboardedAt ? (withoutId(profile) as Profile) : null;
  const all = useMemo(() => (copy ? [...library, ...copy.exercises.map((e) => ({ ...e.data, id: e.id }))] : library), [copy, library]);
  const can = useMemo(() => (copy && me ? { gear: fitTo(copy.program.days, me, all, { equipment: true, goals: false }).swaps, goals: fitTo(copy.program.days, me, all, { equipment: false, goals: true }, catalog?.principles).changes } : null), [copy, all, catalog, JSON.stringify(me)]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = useMemo(() => (copy && me ? fitTo(copy.program.days, me, all, { equipment: gear, goals }, catalog?.principles) : null), [copy, all, gear, goals, catalog, JSON.stringify(me)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (r === null) return <Wait />;
  if ('error' in r) return r.gone ? <Problem title={t('הקישור כבר לא פעיל', 'This link is no longer active')} text={t('מי ששיתף ביטל אותו, או שהכתובת לא שלמה.', 'The sender revoked it, or the address is incomplete.')} /> : <Problem title={t('לא הצלחנו לפתוח את התוכנית', 'Couldn’t open the program')} text={r.error} retry={load} />;
  const save = async () => {
    if (!copy || busy) return; setBusy(true); const id = uid(); const days = fit?.days ?? copy.program.days; const used = new Set(days.flatMap((d) => d.items.map((i) => i.exerciseId)));
    await write([...copy.exercises.filter((e) => used.has(e.id)).map((e) => ({ type: 'exercise' as const, id: e.id, data: e.data })), { type: 'program', id, data: { ...copy.program, days } }]);
    if (me) { nav('/training', { replace: true }); toast(t('התוכנית נוספה לרשימה', 'Added to your programs'), () => activateProgram(id), t('להפעיל', 'Make active')); } else { toast(t('התוכנית נשמרה. עוד כמה שאלות וממשיכים', 'Program saved. A few questions and you’re set')); nav('/welcome', { replace: true }); }
  };
  const fits = (gear ? (fit?.swaps ?? []) : []).length + (fit?.changes.length ?? 0);
  return <Frame><div className="stack-s"><p className="sub">{t(`תוכנית מאת ${r.from}`, `A program from ${r.from}`)}</p><h1>{localName(r.program.name, getLang())}</h1></div>
    <ProgramView p={{ days: copy!.program.days, exercises: Object.fromEntries(copy!.exercises.map((e) => [e.id, e.data])) }} />
    {can && (can.gear.length > 0 || can.goals.length > 0) && <div className="stack"><h2>{t('להתאים אליי', 'Fit it to me')}</h2><div className="list">{can.gear.length > 0 && <Toggle label={t('לציוד ולמגבלות שלי', 'To my equipment and limits')} hint={can.gear.length === 1 ? t('תרגיל אחד להחלפה', '1 exercise to swap') : t(`${can.gear.length} תרגילים להחלפה`, `${can.gear.length} exercises to swap`)} on={gear} onChange={setGear} />}{can.goals.length > 0 && <Toggle label={t('למטרה ולניסיון שלי', 'To my goal and experience')} hint={t('סטים, חזרות וקרבה לכשל', 'Sets, reps and effort')} on={goals} onChange={setGoals} />}</div>{fit && fits > 0 && <FitList {...fit} />}</div>}
    <div className="savebar" style={{ bottom: 'calc(var(--sab) + 16px)' }}><button className="btn primary block" disabled={busy} onClick={() => void save()}>{t('הוספה לתוכניות שלי', 'Add to my programs')}</button></div>
    <p className="cap center">{t('נוצר עותק עצמאי. שינויים שלך לא יגיעו למי ששיתף, ולהפך.', 'You get an independent copy. Your changes never reach the sender, and theirs never reach you.')}</p></Frame>;
}
