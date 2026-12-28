import { type ReactNode, useEffect, useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Check, Copy, Download, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { type Account, finishLeaving, useApp } from '../../lib/app';
import { ApiError, api, cleanRecovery, deriveKey, newRecoveryCode } from '../../lib/api';
import { saveFile } from '../../lib/backup';
import { getKv, guestWork, setKv } from '../../lib/db';
import { t } from '../../lib/i18n';
import { useSync } from '../../lib/hooks';
import { holdSync } from '../../lib/sync';
import { Back, Mark } from '../../ui/kit';
import { iso } from '../../ui/bidi';
import { errText } from './errors';
import { enter, invite } from './session';
import './account.css';

type Mode = 'login' | 'register' | 'recover';
interface Pending { account: Account; code: string; isNew: boolean }
const USER = /^[a-z0-9_.]{3,32}$/, MIN = 10;

export function PasswordInput({ value, onChange, autoComplete, invalid, describedBy, name = 'password' }: { value: string; onChange: (v: string) => void; autoComplete: 'current-password' | 'new-password'; invalid?: boolean; describedBy?: string; name?: string }) {
  const [show, setShow] = useState(false);
  return <span className="pw"><input name={name} type={show ? 'text' : 'password'} dir="ltr" required autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} maxLength={200} value={value} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
    <button type="button" className="icon-btn" aria-pressed={show} aria-label={t('הצגת הסיסמה', 'Show password')} onClick={() => setShow(!show)}>{show ? <EyeOff size={20} /> : <Eye size={20} />}</button></span>;
}
export const passwordIssue = (p: string, username: string) => (p.length < MIN ? t(`לפחות ${MIN} תווים. כמה מילים שקל לזכור עובדות מצוין.`, `At least ${MIN} characters. A few memorable words work well.`) : p.toLowerCase().includes(username.toLowerCase()) && username.length > 2 ? t('הסיסמה לא יכולה להכיל את שם המשתמש.', 'The password can’t contain your username.') : null);

const Shell = ({ title, sub, back, children }: { title: string; sub?: ReactNode; back?: boolean; children: ReactNode }) => {
  useEffect(() => { document.title = `${title} · ${'Form'}`; scrollTo(0, 0); }, [title]);
  return <main className="auth"><div className="row between" style={{ minHeight: 44 }}>{back ? <Back /> : <span />}<span className="brand"><Mark />{'Form'}</span></div><div className="stack-s"><h1>{title}</h1>{sub && <p style={{ color: 'var(--ink-2)' }}>{sub}</p>}</div>{children}</main>;
};

export default function Auth({ mode }: { mode: Mode }) {
  const { account, catalog } = useApp(); const sync = useSync(); const nav = useNavigate(); const expired = !!account && sync.status === 'signed_out';
  const [name, setName] = useState(''); const [username, setUsername] = useState(() => (account?.username ?? '')); const [password, setPassword] = useState(''); const [code, setCode] = useState(''); const [inv, setInv] = useState(invite.get); const [setup, setSetup] = useState(''); const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const [tried, setTried] = useState(false); const [pending, setPending] = useState<Pending | null>(null); const [ask, setAsk] = useState<Account | null>(null); const hint = useId();
  useEffect(() => { setError(null); setTried(false); }, [mode]);
  // The code was generated but the app closed before it was saved: show it again rather than leaving an account without a way back in.
  useEffect(() => { void getKv<Pending>('pendingRecovery').then((p) => { if (p) setPending(p); }); }, []);

  const user = username.trim().toLowerCase(); const badUser = !USER.test(user); const issue = passwordIssue(password, user); const needInvite = !owner && (catalog?.registration ?? 'invite') === 'invite';
  const submit = async () => {
    setTried(true); setError(null); if (busy) return;
    if (badUser || !password || (mode !== 'login' && issue) || (mode === 'register' && (!name.trim() || (needInvite && !inv.trim()) || (owner && !setup.trim()))) || (mode === 'recover' && cleanRecovery(code).length < 20)) return;
    setBusy(t('מגן על הסיסמה במכשיר…', 'Protecting your password on this device…')); holdSync(true);
    try {
      await new Promise((r) => setTimeout(r, 30)); // lets the progress line paint before the heavy work
      const key = await deriveKey(password, user); await finishLeaving(); // an unfinished sign-out must not end the new session
      if (mode === 'login') {
        setBusy(t('מתחבר…', 'Signing in…')); const { user: a } = await api<{ user: Account }>('/auth/login', { body: { username: user, key } });
        if (await guestWork()) { setBusy(null); setAsk(a); return; }
        setBusy(t('מביא את הנתונים שלך…', 'Fetching your data…')); await enter(a, false); return;
      }
      const fresh = newRecoveryCode(); const freshKey = await deriveKey(cleanRecovery(fresh), user); let a: Account;
      if (mode === 'register') { setBusy(t('יוצר חשבון…', 'Creating your account…')); a = (await api<{ user: Account }>('/auth/register', { body: { username: user, name: name.trim(), key, recoveryKey: freshKey, ...(owner ? { setupCode: setup.trim() } : inv.trim() ? { inviteCode: inv.trim() } : {}) } })).user; invite.clear(); }
      else { const old = await deriveKey(cleanRecovery(code), user); setBusy(t('מחליף סיסמה…', 'Changing your password…')); a = (await api<{ user: Account }>('/auth/recover', { body: { username: user, recoveryKey: old, newKey: key, newRecoveryKey: freshKey } })).user; }
      const p = { account: a, code: fresh, isNew: mode === 'register' }; await setKv('pendingRecovery', p); setPending(p); setBusy(null);
    } catch (e) {
      holdSync(false); setBusy(null);
      setError(mode === 'recover' && e instanceof ApiError && e.code === 'bad_credentials' ? t('שם המשתמש או קוד השחזור לא נכונים. כל קוד עובד פעם אחת בלבד.', 'Wrong username or recovery code. Each code works only once.') : mode === 'login' && e instanceof ApiError && e.code === 'account_disabled' ? t('החשבון הושבת על ידי מנהל האפליקציה.', 'This account was disabled by the administrator.') : errText(e));
    }
  };

  if (ask) return <Adopt account={ask} />;
  if (pending) return <SaveCode pending={pending} onAsk={setAsk} />;
  if (account && !expired) return <Shell title={t('יש כאן חשבון מחובר', 'Already signed in')} sub={t(`מחובר כ-${account.name}. כדי לעבור לחשבון אחר צריך קודם להתנתק.`, `Signed in as ${account.name}. Sign out first to use another account.`)}><div className="stack"><button className="btn primary block" onClick={() => nav('/', { replace: true })}>{t('להמשיך לאפליקציה', 'Continue')}</button><Link className="btn block" to="/settings/account">{t('לניהול החשבון', 'Manage account')}</Link></div></Shell>;

  const T = {
    login: { h: t('התחברות', 'Sign in'), sub: expired ? t('ההתחברות פגה. השינויים שלך שמורים במכשיר ויעלו אחרי הכניסה.', 'Your session expired. Your changes are safe on this device and will upload once you’re in.') : null, go: t('כניסה', 'Sign in') },
    register: { h: t('יצירת חשבון', 'Create an account'), sub: t('גיבוי וסנכרון בין מכשירים. מה שכבר תיעדת כאן יעבור לחשבון.', 'Backup and sync across devices. Anything you’ve logged here moves with you.'), go: t('יצירת חשבון', 'Create account') },
    recover: { h: t('שחזור גישה', 'Recover access'), sub: t('עם קוד השחזור שנשמר בהרשמה אפשר לבחור סיסמה חדשה. מכשירים אחרים ינותקו.', 'Use the recovery code you saved at sign-up to set a new password. Other devices will be signed out.'), go: t('החלפת הסיסמה', 'Set new password') },
  }[mode];
  return <Shell title={T.h} sub={T.sub} back>
    <form method="post" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {error && <p className="err" role="alert">{error}</p>}
      {mode === 'register' && <Row label={t('איך לקרוא לך?', 'Your name')} bad={tried && !name.trim() ? t('צריך שם', 'A name is needed') : null}><input name="name" autoComplete="name" maxLength={80} value={name} aria-invalid={(tried && !name.trim()) || undefined} onChange={(e) => setName(e.target.value)} /></Row>}
      <Row label={t('שם משתמש', 'Username')} bad={tried && badUser ? iso(t('3–32 תווים: אותיות באנגלית, מספרים, נקודה או קו תחתון', '3–32 characters: English letters, digits, dot or underscore')) : null}><input name="username" dir="ltr" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} value={username} aria-invalid={(tried && badUser) || undefined} onChange={(e) => setUsername(e.target.value)} /></Row>
      {mode === 'recover' && <Row label={t('קוד שחזור', 'Recovery code')} bad={tried && cleanRecovery(code).length < 20 ? t('הקוד קצר מדי. יש בו 24 תווים.', 'That’s too short. The code has 24 characters.') : null}><input name="recovery-code" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} value={code} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" aria-invalid={(tried && cleanRecovery(code).length < 20) || undefined} onChange={(e) => setCode(e.target.value)} /></Row>}
      <div className="field"><label className="field"><span>{mode === 'login' ? t('סיסמה', 'Password') : t('סיסמה חדשה', 'New password')}</span><PasswordInput value={password} onChange={setPassword} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} describedBy={hint} invalid={tried && (!password || (mode !== 'login' && !!issue))} /></label>
        <span id={hint} className={`cap${tried && (mode === 'login' ? !password : issue) ? ' bad' : ''}`}>{mode === 'login' ? (tried && !password ? t('צריך סיסמה', 'A password is needed') : '') : (issue && (password || tried) ? issue : t('הסיסמה עצמה לא יוצאת מהמכשיר.', 'The password itself never leaves this device.'))}</span></div>
      {mode === 'register' && !owner && (needInvite || inv) && <Row label={t('קוד הזמנה', 'Invitation code')} bad={tried && needInvite && !inv.trim() ? t('צריך קוד ממי שכבר משתמש באפליקציה', 'You need a code from someone who uses the app') : null}><input name="invite" dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} value={inv} aria-invalid={(tried && needInvite && !inv.trim()) || undefined} onChange={(e) => setInv(e.target.value)} /></Row>}
      {mode === 'register' && owner && <Row label={t('קוד הקמה', 'Setup code')} bad={tried && !setup.trim() ? t('הקוד הוגדר בהתקנת השרת (SETUP_CODE)', 'It was set when the server was installed (SETUP_CODE)') : null}><input name="setup" dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} value={setup} onChange={(e) => setSetup(e.target.value)} /></Row>}
      <button className="btn primary block" disabled={!!busy}>{busy ? <><LoaderCircle size={20} className="spin" aria-hidden />{busy}</> : T.go}</button><span className="sr" role="status">{busy}</span>
    </form>
    <div className="stack-s" style={{ justifyItems: 'center' }}>
      {mode === 'login' && <><Link className="link" to="/recover">{t('שכחתי סיסמה', 'Forgot password')}</Link><Link className="link" to="/register">{t('אין לי חשבון עדיין', 'I don’t have an account yet')}</Link></>}
      {mode === 'register' && <><Link className="link" to="/login">{t('כבר יש לי חשבון', 'I already have an account')}</Link><button className="link" onClick={() => setOwner(!owner)}>{owner ? t('יש לי קוד הזמנה', 'I have an invitation code') : t('זו התקנה חדשה ואני הבעלים', 'This is a new installation and I’m the owner')}</button></>}
      {mode === 'recover' && <Link className="link" to="/login">{t('נזכרתי בסיסמה', 'I remember my password')}</Link>}
      {!account && <p className="cap center">{t('אפשר להשתמש גם בלי חשבון. הנתונים נשארים במכשיר הזה בלבד.', 'You can use the app without an account. Data then stays on this device only.')}</p>}
    </div>
  </Shell>;
}
const Row = ({ label, bad, children }: { label: string; bad: string | null; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{bad && <span className="cap bad" role="alert">{bad}</span>}</label>;

/** Someone who already has an account signs in where things were logged without one. It may be another person's phone, so nothing moves unasked. */
function Adopt({ account }: { account: Account }) {
  const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false); const go = (adopt: boolean) => { setBusy(true); setFailed(false); enter(account, false, adopt).catch(() => { setFailed(true); setBusy(false); }); };
  return <Shell title={t('להוסיף את מה שנרשם כאן?', 'Add what was logged here?')} sub={t(`במכשיר הזה יש רישומים שנעשו בלי חשבון. אפשר להוסיף אותם לחשבון של ${account.name}, או להשאיר אותם במכשיר בלבד.`, `This device has entries made without an account. They can be added to ${account.name}’s account, or stay on this device only.`)}>
    {failed && <p className="cap bad" role="alert">{t('ההעברה לא הצליחה, ושום דבר לא נמחק. ייתכן שאין מקום פנוי במכשיר.', 'The move didn’t work, and nothing was deleted. The device may be out of space.')}</p>}
    <div className="stack"><button className="btn primary block" disabled={busy} onClick={() => go(true)}>{busy ? <LoaderCircle size={20} className="spin" aria-label={t('טוען', 'Loading')} /> : t('להוסיף לחשבון', 'Add to the account')}</button><button className="btn block" disabled={busy} onClick={() => go(false)}>{t('להשאיר במכשיר', 'Leave on this device')}</button></div>
    <p className="cap">{t('מה שנשאר במכשיר לא עולה לשרת, ויופיע שוב אחרי התנתקות.', 'What stays here is not uploaded, and shows again after signing out.')}</p></Shell>;
}

function SaveCode({ pending, onAsk }: { pending: Pending; onAsk: (a: Account) => void }) {
  const { account: a, code, isNew } = pending; const [saved, setSaved] = useState<'copy' | 'file' | null>(null); const [sure, setSure] = useState(false); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => e.preventDefault(); if (!busy) addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [busy]);
  const copy = async () => { try { await navigator.clipboard.writeText(code); setSaved('copy'); setFailed(false); } catch { setFailed(true); } };
  const file = async () => { await saveFile(new Blob([`${'Form'}\n${location.origin}\n\n${t('שם משתמש', 'Username')}: ${a.username}\n${t('קוד שחזור', 'Recovery code')}: ${code}\n\n${t('הקוד מאפשר להיכנס לחשבון ולבחור סיסמה חדשה. לא לשתף אותו עם אף אחד.', 'This code opens the account and sets a new password. Never share it.')}\n`], { type: 'text/plain;charset=utf-8' }), `form-recovery-${a.username}.txt`); setSaved('file'); };
  const finish = async () => { setBusy(true); await new Promise((r) => setTimeout(r)); await setKv('pendingRecovery', null); if (!isNew && (await guestWork())) { onAsk(a); return; } await enter(a, isNew); };
  return <Shell title={t('לשמור את קוד השחזור', 'Save your recovery code')} sub={t('זו הדרך היחידה לחזור לחשבון אם הסיסמה תישכח. אין איפוס במייל, והקוד לא יוצג שוב.', 'It’s the only way back in if you forget the password. There’s no email reset, and it won’t be shown again.')}>
    <div className="code" aria-label={t('קוד שחזור', 'Recovery code')}>{code.split('-').map((x, i) => <span key={i}>{x}</span>)}</div>
    <div className="pair" style={{ gridTemplateColumns: '1fr 1fr' }}><button className="btn" onClick={() => void copy()}>{saved === 'copy' ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}{saved === 'copy' ? t('הועתק', 'Copied') : t('העתקה', 'Copy')}</button><button className="btn" onClick={() => void file()}>{saved === 'file' ? <Check size={18} aria-hidden /> : <Download size={18} aria-hidden />}{t('כקובץ', 'As a file')}</button></div>
    {failed && <p className="cap bad" role="alert">{t('ההעתקה נחסמה. אפשר לשמור כקובץ או לכתוב את הקוד.', 'Copying was blocked. Save it as a file or write it down.')}</p>}
    <div className="list"><label><span className="grow">{t('הקוד שמור במקום בטוח', 'The code is stored somewhere safe')}<span className="cap" style={{ display: 'block' }}>{t('למשל במנהל סיסמאות', 'For example in a password manager')}</span></span><input type="checkbox" role="switch" className="switch" checked={sure} onChange={(e) => setSure(e.target.checked)} /></label></div>
    <button className="btn primary block" disabled={!sure || busy} onClick={() => void finish()}>{busy ? <LoaderCircle size={20} className="spin" aria-label={t('טוען', 'Loading')} /> : t('סיום', 'Done')}</button>
  </Shell>;
}
