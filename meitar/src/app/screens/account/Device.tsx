import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { asset } from '../../lib/host';
import { Link } from 'react-router';
import { BellOff, BellRing, ExternalLink, Plus, X } from 'lucide-react';
import type { HomePart, NotifyKind, Prefs } from '../../../shared/model';
import { useApp } from '../../lib/app';
import { all, write } from '../../lib/db';
import { t, tl } from '../../lib/i18n';
import { DAYS, NOTIFYN } from '../../lib/names';
import { disableNotifications, enableNotifications, isIos, notificationState, type PushState, pushWakeups } from '../../lib/notify';
import { inQuiet } from '../../lib/quiet';
import { Confirm, Page, Section, Seg, Toggle, toast } from '../../ui/kit';
import { InstallHint, isStandalone } from '../Install';

export type DeviceScreen = 'app' | 'notifications' | 'ai' | 'install' | 'about';
export default function Device({ screen }: { screen: DeviceScreen }) { switch (screen) { case 'app': return <Look />; case 'notifications': return <Alerts />; case 'ai': return <Ai />; case 'install': return <Install />; case 'about': return <About />; } }
const Foot = ({ children }: { children: ReactNode }) => <p className="cap foot">{children}</p>;

function Look() {
  const { prefs: p, setPrefs } = useApp(); const hidden = p.homeHide ?? []; const trains = p.modules.training !== false;
  const home: [HomePart, string, boolean][] = [['plan', t('רשימת התרגילים של האימון הבא', 'Exercises of the next workout'), trains], ['week', t('אימונים השבוע', 'Workouts this week'), trains], ['sleep', t('שינה', 'Sleep'), p.modules.recovery], ['insight', t('תובנה אחת חשובה', 'One important insight'), true], ['food', t('תזונה וקיצור להוספת אוכל', 'Food and a shortcut to add it'), p.modules.nutrition && trains]];
  return <Page title={t('שפה, מסך הבית וטיימר', 'Language, home screen and timer')} back="/settings">
    <Section title={t('שפה', 'Language')}><Seg label={t('שפה', 'Language')} value={p.lang} onChange={(lang) => void setPrefs({ lang })} options={[['he', 'עברית'], ['en', 'English']]} /></Section>
    <Section title={t('יחידות משקל', 'Weight units')}><Seg label={t('יחידות', 'Units')} value={p.units} onChange={(units) => void setPrefs({ units })} options={[['kg', t('קילוגרם', 'Kilograms')], ['lb', t('פאונד', 'Pounds')]]} /><Foot>{t('התיעוד הקיים מומר לתצוגה בלבד ולא משתנה.', 'Existing entries are converted for display only.')}</Foot></Section>
    <Section title={t('מראה', 'Appearance')}><Seg label={t('מראה', 'Appearance')} value={p.theme} onChange={(theme) => void setPrefs({ theme })} options={[['system', t('לפי המכשיר', 'System')], ['light', t('בהיר', 'Light')], ['dark', t('כהה', 'Dark')]]} /></Section>
    <Section title={t('טיימר מנוחה', 'Rest timer')}><div className="list"><Toggle label={t('להתחיל לבד אחרי כל סט', 'Start after every set')} on={p.restAutoStart} onChange={(x) => void setPrefs({ restAutoStart: x })} /><Toggle label={t('צליל בסיום', 'Sound when it ends')} on={p.restSound} onChange={(x) => void setPrefs({ restSound: x })} /></div><Foot>{t('אורך המנוחה נקבע לכל תרגיל, בתוכנית שבמסך האימונים.', 'How long to rest is set for each exercise, in the program under Training.')}</Foot></Section>
    <Section title={t('מה מופיע באפליקציה', 'What the app shows')}><div className="list"><Toggle label={t('אימונים', 'Training')} on={p.modules.training !== false} onChange={(x) => void setPrefs({ modules: { ...p.modules, training: x } })} /><Toggle label={t('תזונה', 'Food')} on={p.modules.nutrition} onChange={(x) => void setPrefs({ modules: { ...p.modules, nutrition: x } })} /><Toggle label={t('שינה והתאוששות', 'Sleep and recovery')} on={p.modules.recovery} onChange={(x) => void setPrefs({ modules: { ...p.modules, recovery: x } })} />{p.modules.nutrition && <Toggle label={t('להסתיר קלוריות', 'Hide calories')} hint={t('היומן נשאר, המספרים לא מוצגים', 'The diary stays, the numbers don’t show')} on={p.hideCalories} onChange={(x) => void setPrefs({ hideCalories: x })} />}</div><Foot>{t('הסתרה לא מוחקת נתונים.', 'Hiding never deletes data.')}</Foot></Section>
    <Section title={t('מה מופיע במסך הבית', 'What the home screen shows')}><div className="list">{home.filter((x) => x[2]).map(([k, label]) => <Toggle key={k} label={label} on={!hidden.includes(k)} onChange={(x) => void setPrefs({ homeHide: x ? hidden.filter((h) => h !== k) : [...hidden, k] })} />)}</div><Foot>{t('כפתור האימון ואזהרה על התאוששות נמוכה מופיעים תמיד.', 'The workout button and a low-recovery warning always show.')}</Foot></Section>
  </Page>;
}

/* ---------------------------------------------------------- notifications */
const GROUPS: { he: string; en: string; kinds: NotifyKind[] }[] = [{ he: 'אימון', en: 'Training', kinds: ['rest', 'workout', 'load_increase', 'trend', 'muscle_gap'] }, { he: 'יום־יום', en: 'Daily', kinds: ['nutrition', 'water', 'supplement', 'sleep', 'recovery'] }, { he: 'סיכום', en: 'Summary', kinds: ['weekly'] }];
function Alerts() {
  const { prefs: p, setPrefs, features, profile, account } = useApp(); const [state, setState] = useState<PushState | null>(null); const [busy, setBusy] = useState(false); const T = p.notifyTimes;
  const look = useCallback(() => void notificationState(features.push).then((s) => setState((old) => (old === 'failed' && s === 'off' ? old : s))).catch(() => setState('unsupported')), [features.push]);
  useEffect(() => { look(); document.addEventListener('visibilitychange', look); return () => document.removeEventListener('visibilitychange', look); }, [look, account]);
  const save = async (c: Partial<Prefs>) => { await setPrefs(c); void pushWakeups(); };
  const times = (c: Partial<Prefs['notifyTimes']>) => void save({ notifyTimes: { ...T, ...c } });
  const enable = async () => { setBusy(true); const r = await enableNotifications(features.push); setState(r); setBusy(false); };
  const quietAt = (x: string) => { const [h, m] = x.split(':').map(Number); return inQuiet(new Date(2026, 0, 4, h, m).getTime(), p.quiet); };
  const time = (label: string, v: string, on: (x: string) => void) => <input type="time" aria-label={label} value={v} onChange={(e) => e.target.value && on(e.target.value)} />;
  const Quieted = ({ at }: { at: string }) => quietAt(at) ? <span className="cap warn">{t('בתוך השעות השקטות, ולכן לא תישלח', 'Inside quiet hours, so it won’t be sent')}</span> : null;
  const extra = (k: NotifyKind): ReactNode => {
    if (k === 'workout') return <><div className="row between"><span className="sub">{t('בשעה', 'At')}</span>{time(tl(NOTIFYN.workout), T.workout, (x) => times({ workout: x }))}</div><Quieted at={T.workout} />{!profile?.preferredDays.length && <span className="cap warn">{t('עוד לא נבחרו ימי אימון, ולכן אין מתי לשלוח.', 'No training days are set, so there’s no day to send it.')} <Link to="/settings/schedule">{t('לבחירת ימים', 'Choose days')}</Link></span>}</>;
    if (k === 'nutrition' || k === 'sleep') return <><div className="row between"><span className="sub">{t('בשעה, רק אם עוד לא תועד', 'At, only if nothing is logged')}</span>{time(tl(NOTIFYN[k]), T[k], (x) => times({ [k]: x }))}</div><Quieted at={T[k]} /></>;
    if (k === 'water') return <div className="chips">{T.water.map((w, i) => <span key={i} className="row" style={{ gap: 0 }}>{time(`${tl(NOTIFYN.water)} ${i + 1}`, w, (x) => times({ water: T.water.map((y, j) => (j === i ? x : y)) }))}<button className="icon-btn" aria-label={t(`הסרת ${w}`, `Remove ${w}`)} onClick={() => times({ water: T.water.filter((_, j) => j !== i) })}><X size={18} /></button></span>)}{T.water.length < 8 && <button className="link" onClick={() => times({ water: [...T.water, '14:00'] })}><Plus size={18} aria-hidden />{t('שעה נוספת', 'Add a time')}</button>}{T.water.some(quietAt) && <span className="cap warn">{t('שעות שבתוך השעות השקטות לא יישלחו', 'Times inside quiet hours won’t be sent')}</span>}</div>;
    if (k === 'supplement') return <span className="cap">{t('השעה נקבעת לכל תוסף, ברשימת התוספים שביומן.', 'Each supplement has its own time, set in the supplements list in the diary.')} <Link to="/nutrition?sheet=supplements">{t('לרשימה', 'Open the list')}</Link></span>;
    if (k === 'weekly') return <><div className="row between"><select aria-label={t('יום', 'Day')} value={T.weeklyDay} onChange={(e) => times({ weeklyDay: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={i} value={i}>{t(`יום ${d.he}`, d.en)}</option>)}</select>{time(tl(NOTIFYN.weekly), T.weekly, (x) => times({ weekly: x }))}</div><Quieted at={T.weekly} /></>;
    return null;
  };
  const S: Record<PushState, { ok?: boolean; h: string; text: string; act?: ReactNode }> = {
    on: { ok: true, h: t('פעילות במכשיר הזה', 'On for this device'), text: t('יגיעו גם כשהאפליקציה סגורה. התוכן נוצר במכשיר ולא עובר דרך השרת.', 'They arrive even when the app is closed. The text is created on your device and never passes through the server.'), act: <div className="row wrap"><button className="btn small" onClick={async () => { const r = await navigator.serviceWorker.getRegistration(); await r?.showNotification(t('ככה נראית התראה', 'This is what a notification looks like'), { icon: '/icon-192.png', tag: 'test' }); }}>{t('לנסות עכשיו', 'Try one now')}</button><button className="btn small" onClick={async () => { await disableNotifications(); look(); }}>{t('לכבות במכשיר הזה', 'Turn off here')}</button></div> },
    ask: { h: t('עוד לא הופעלו', 'Not turned on yet'), text: t('המכשיר יבקש אישור פעם אחת. אפשר לבחור כאן בדיוק מה יישלח.', 'Your device will ask once. You choose below exactly what gets sent.'), act: <button className="btn primary block" disabled={busy} onClick={() => void enable()}>{t('להפעיל התראות', 'Turn on notifications')}</button> },
    off: { h: t('כבויות במכשיר הזה', 'Off for this device'), text: t('ההרשאה קיימת, אבל המכשיר לא רשום לקבלת התראות.', 'Permission is granted, but this device isn’t registered to receive them.'), act: <button className="btn primary block" disabled={busy} onClick={() => void enable()}>{t('להפעיל התראות', 'Turn on notifications')}</button> },
    failed: { h: t('ההפעלה לא הצליחה', 'Couldn’t turn them on'), text: t('כדאי לבדוק את החיבור לרשת ולנסות שוב.', 'Check your connection and try again.'), act: <button className="btn primary block" disabled={busy} onClick={() => void enable()}>{t('לנסות שוב', 'Try again')}</button> },
    denied: { h: t('חסומות בהגדרות המכשיר', 'Blocked in device settings'), text: isIos() ? t('באייפון: הגדרות, התראות, Form, ואז ״אפשר התראות״.', 'On iPhone: Settings, Notifications, Form, then Allow Notifications.') : t('בדפדפן: סמל המנעול או ההגדרות ליד הכתובת, ואז לאפשר התראות לאתר.', 'In your browser: the lock or settings icon by the address, then allow notifications for this site.') },
    needs_install: { h: t('צריך להתקין קודם', 'Install first'), text: t('באייפון התראות עובדות רק כשהאפליקציה במסך הבית.', 'On iPhone, notifications work only from the Home Screen app.'), act: <Link className="btn primary block" to="/settings/install">{t('איך מתקינים', 'How to install')}</Link> },
    needs_account: { h: t('צריך חשבון', 'An account is needed'), text: t('כדי להעיר את המכשיר כשהאפליקציה סגורה, השרת צריך לדעת מתי. בלי חשבון, רק סיום מנוחה יופיע, וכל עוד האפליקציה פתוחה ברקע.', 'To wake your device while the app is closed, the server has to know when. Without an account only the rest timer alerts, and only while the app is open in the background.'), act: <Link className="btn primary block" to="/register">{t('יצירת חשבון', 'Create an account')}</Link> },
    local_only: { h: t('חלקיות', 'Partly available'), text: t('השרת הזה לא שולח התראות. סיום מנוחה יופיע כל עוד האפליקציה פתוחה ברקע, ושאר התזכורות לא יגיעו.', 'This server doesn’t send notifications. The rest timer alerts while the app is open in the background; other reminders won’t arrive.') },
    unsupported: { h: t('לא נתמכות בדפדפן הזה', 'Not supported in this browser'), text: t('אפשר לנסות ב-Safari באייפון אחרי התקנה, או ב-Chrome.', 'Try Safari on iPhone after installing, or Chrome.') },
  };
  const s = state && S[state];
  return <Page title={t('התראות', 'Notifications')} back="/settings">
    <div className="card stack" aria-busy={!s} style={{ minHeight: 120 }}>{s && <><h2 className="row">{s.ok ? <BellRing size={22} className="good" aria-hidden /> : <BellOff size={22} className="warn" aria-hidden />}{s.h}</h2><p className="sub">{s.text}</p>{s.act}</>}</div>
    {GROUPS.map((g) => { const kinds = g.kinds.filter((k) => !((k === 'nutrition' || k === 'water' || k === 'supplement') && !p.modules.nutrition) && !(g.en === 'Training' && p.modules.training === false) && !((k === 'sleep' || k === 'recovery') && !p.modules.recovery)); return kinds.length > 0 && <Section key={g.he} title={t(g.he, g.en)}><div className="list">{kinds.map((k) => { const on = !!p.notify[k]; const more = on ? extra(k) : null; const tg = <Toggle label={tl(NOTIFYN[k])} on={on} onChange={(x) => void save({ notify: { ...p.notify, [k]: x } })} />; return more ? <div key={k} className="tall" data-kind={k}><div className="tgl">{tg}</div>{more}</div> : <div key={k} className="tgl">{tg}</div>; })}</div></Section>; })}
    <Section title={t('שעות שקטות', 'Quiet hours')}><div className="list"><div className="tgl"><Toggle label={t('להשתיק בלילה', 'Silence at night')} on={p.quiet.on} onChange={(on) => void save({ quiet: { ...p.quiet, on } })} /></div>{p.quiet.on && <div><span className="grow">{t('משעה', 'From')}</span>{time(t('תחילת השעות השקטות', 'Quiet hours start'), p.quiet.from, (from) => void save({ quiet: { ...p.quiet, from } }))}</div>}{p.quiet.on && <div><span className="grow">{t('עד שעה', 'Until')}</span>{time(t('סוף השעות השקטות', 'Quiet hours end'), p.quiet.to, (to) => void save({ quiet: { ...p.quiet, to } }))}</div>}</div><Foot>{t('רק טיימר מנוחה של אימון פעיל עובר.', 'Only the rest timer of a running workout gets through.')}</Foot></Section>
  </Page>;
}

/* --------------------------------------------------------------- privacy & AI */
function Ai() {
  const { prefs: p, setPrefs, features, account } = useApp(); const [wipe, setWipe] = useState(false); const share = (c: Partial<Prefs['aiShare']>) => void setPrefs({ aiShare: { ...p.aiShare, ...c } });
  const erase = async () => { const rows = [...(await all('message')).map((m) => ({ type: 'message' as const, id: m.id, data: null })), ...(await all('conversation')).map((c) => ({ type: 'conversation' as const, id: c.id, data: null }))]; await write(rows); toast(rows.length ? t('השיחות נמחקו', 'Conversations deleted') : t('אין שיחות למחיקה', 'There are no conversations')); };
  return <Page title={t('מאמן ובינה מלאכותית', 'Coach and AI')} back="/settings">
    <p className="sub hint">{t('המאמן הבסיסי, ההמלצות והחישובים עובדים במכשיר ולא שולחים כלום. שתי האפשרויות כאן משתמשות במודל Claude של Anthropic, והן כבויות עד שמפעילים אותן.', 'The basic coach, suggestions and calculations run on your device and send nothing. The two options here use Anthropic’s Claude model and stay off until you turn them on.')}</p>
    {(!features.ai || !account) && <p className="note" role="status">{!features.ai ? t('הבינה המלאכותית לא מוגדרת בשרת הזה כרגע. אפשר לשמור בחירה, ועד אז שום דבר לא נשלח.', 'AI isn’t set up on this server right now. You can save a choice; until then nothing is sent.') : <>{t('נדרש חשבון כדי להשתמש בזה.', 'You need an account to use this.')} <Link className="txt" to="/register">{t('יצירת חשבון', 'Create one')}</Link></>}</p>}
    <Section title={t('הסכמה', 'Consent')}><div className="list">
      <Toggle label={t('שיחה חופשית עם המאמן', 'Open conversation with the coach')} hint={t('השאלות שלך והנתונים שמאושרים למטה יישלחו ל-Anthropic', 'Your questions and the data allowed below are sent to Anthropic')} on={p.aiConsent} onChange={(x) => void setPrefs({ aiConsent: x })} />
      <Toggle label={t('זיהוי ארוחה מצילום', 'Recognising meals from photos')} hint={t('כל תמונה שבוחרים לנתח תישלח ל-Anthropic', 'Each photo you choose to analyse is sent to Anthropic')} on={p.photoConsent} onChange={(x) => void setPrefs({ photoConsent: x })} /></div><Foot>{t('כל אחת נפרדת, ואפשר לבטל בכל רגע. מרגע הביטול לא נשלח יותר מידע.', 'Each is separate and can be withdrawn at any time. Nothing more is sent from that moment.')}</Foot></Section>
    {p.aiConsent && <Section title={t('מה המאמן יכול לראות', 'What the coach may see')}><div className="list">
      <div><span className="grow">{t('אימונים, תוכניות ומטרות', 'Workouts, programs and goals')}</span><span className="value">{t('תמיד', 'Always')}</span></div>
      <Toggle label={t('תזונה', 'Food')} on={p.aiShare.nutrition} onChange={(x) => share({ nutrition: x })} /><Toggle label={t('שינה והתאוששות', 'Sleep and recovery')} on={p.aiShare.recovery} onChange={(x) => share({ recovery: x })} /><Toggle label={t('משקל ומדידות גוף', 'Body weight and measurements')} on={p.aiShare.body} onChange={(x) => share({ body: x })} /><Toggle label={t('מגבלות וכאבים', 'Limitations and pain')} on={p.aiShare.limitations} onChange={(x) => share({ limitations: x })} /></div><Foot>{t('תמונות התקדמות לא נשלחות לעולם.', 'Progress photos are never sent.')}</Foot></Section>}
    <Section title={t('מה נשמר ואיפה', 'What is kept, and where')}><div className="card stack sub">
      <p><b>{t('אצלך. ', 'With you. ')}</b>{t('השיחות נשמרות במכשיר ובחשבון שלך, ואפשר למחוק אותן.', 'Conversations are kept on your device and in your account, and you can delete them.')}</p>
      <p><b>{t('בשרת של Form. ', 'On the Form server. ')}</b>{t('הבקשה והתמונה עוברות דרכו בלי להישמר. נספרות רק הבקשות שלך ביום, והעלות החודשית של כל המשתמשים יחד, בלי שמות.', 'Requests and photos pass through without being stored. Only your daily request count is kept, and one monthly cost total for all users together, without names.')}</p>
      <p><b>{t('אצל Anthropic. ', 'With Anthropic. ')}</b>{t('בקשות ותשובות נמחקות תוך 30 יום. תוכן שסומן כחשד להפרת כללי השימוש עשוי להישמר עד שנתיים. ביטול ההסכמה לא מוחק מה שכבר נשלח. העיבוד עשוי להיעשות מחוץ לישראל.', 'Requests and replies are deleted within 30 days. Content flagged as a possible breach of the usage policy may be kept for up to 2 years. Withdrawing consent doesn’t erase what was already sent. Processing may happen outside your country.')} <a className="txt" href="https://privacy.anthropic.com" target="_blank" rel="noreferrer">{t('למדיניות של Anthropic', 'Anthropic’s policy')}<ExternalLink size={13} aria-hidden style={{ marginInlineStart: 4, verticalAlign: '-1px' }} /></a></p></div></Section>
    <button className="link danger" style={{ justifySelf: 'start', paddingInline: 4 }} onClick={() => setWipe(true)}>{t('מחיקת כל השיחות עם המאמן', 'Delete all coach conversations')}</button>
    <Confirm open={wipe} onClose={() => setWipe(false)} title={t('למחוק את כל השיחות?', 'Delete all conversations?')} body={t('הן יימחקו מהמכשיר ומהחשבון, בלי אפשרות לשחזר. אימונים וארוחות שנרשמו דרך השיחה נשארים.', 'They are removed from this device and your account and can’t be restored. Workouts and meals logged through chat stay.')} action={t('מחיקה', 'Delete')} danger onConfirm={() => void erase()} />
  </Page>;
}

function Install() {
  const { account } = useApp();
  return <Page title={t('התקנה במסך הבית', 'Add to Home Screen')} back="/settings"><InstallHint always />
    {!isStandalone() && <Section title={t('מכשירים אחרים', 'Other devices')}><div className="card stack sub"><p><b>{t('אנדרואיד: ', 'Android: ')}</b>{t('ב-Chrome, תפריט שלוש הנקודות ואז ״התקנת אפליקציה״.', 'in Chrome, the three-dot menu, then Install app.')}</p><p><b>{t('מחשב: ', 'Computer: ')}</b>{t('ב-Chrome או Edge, סמל ההתקנה בקצה שורת הכתובת.', 'in Chrome or Edge, the install icon at the end of the address bar.')}</p>{account && <p>{t('אחרי ההתקנה נכנסים עם אותו שם משתמש, והנתונים מגיעים לבד.', 'After installing, sign in with the same username and your data follows.')}</p>}</div></Section>}
  </Page>;
}

const LICENCES: [string, string, string, string][] = [
  ['Open Food Facts', 'ODbL 1.0 / DbCL 1.0', 'מוצרים ארוזים וברקודים|Packaged products and barcodes', 'https://openfoodfacts.org'],
  ['משרד הבריאות, data.gov.il|Israeli Ministry of Health, data.gov.il', 'Other (Open)', 'ערכים תזונתיים של מזון ישראלי|Nutrition values of Israeli food', 'https://data.gov.il/dataset/nutrition-database'],
  ['Europe PMC', 'PubMed', 'חיפוש מחקרים חדשים. נשלחות רק מילות הנושא|Search for new studies. Only the topic words are sent', 'https://europepmc.org'],
  ['USDA FoodData Central', 'CC0 1.0', 'מזון כללי, כשמוגדר בשרת|General foods, when set up on the server', 'https://fdc.nal.usda.gov'],
  ['body-highlighter', 'MIT © 2020 GV79', 'ציור מפת השרירים|Muscle map artwork', 'https://github.com/giavinh79/react-body-highlighter'],
  ['Lucide', 'ISC', 'סמלים|Icons', 'https://lucide.dev'],
  ['Karantina', 'SIL OFL 1.1', 'גופן הכותרות|Heading typeface', 'https://fonts.google.com/specimen/Karantina'],
  ['Three.js, Lenis', 'MIT', 'דף הפתיחה|Opening page', 'https://threejs.org'],
  ['GSAP', 'Standard no-charge', 'תנועה בדף הפתיחה|Motion on the opening page', 'https://gsap.com/standard-license'],
  ['React, React Router, Hono, Zod, Workbox', 'MIT', 'קוד|Code', 'https://react.dev'],
  ['Dexie', 'Apache-2.0', 'אחסון במכשיר|On-device storage', 'https://dexie.org'],
  ['barcode-detector, zxing-wasm', 'MIT', 'קריאת ברקודים|Barcode reading', 'https://github.com/Sec-ant/barcode-detector'],
  ['נוסחי הרישיונות|Licence texts', '', 'קובץ אחד עם הנוסחים המלאים|One file with the full texts', asset('/licenses.txt')],
];
function About() {
  const { catalog, features } = useApp(); const two = (x: string) => { const [he, en] = x.split('|'); return t(he!, en ?? he!); };
  return <Page title={t('אודות ורישיונות', 'About and licences')} back="/settings">
    <div className="list"><div><span className="grow">{t('גרסה', 'Version')}</span><bdi className="num value" dir="ltr">{__APP_VERSION__}</bdi></div><div><span className="grow">{t('גרסת קטלוג', 'Catalog version')}</span><bdi className="num value" dir="ltr">{catalog?.version ?? '–'}</bdi></div><div><span className="grow">{t('שירותים בשרת הזה', 'Services on this server')}</span><span className="value">{[features.ai && t('בינה מלאכותית', 'AI'), features.push && t('התראות', 'Notifications'), features.usda && 'USDA'].filter(Boolean).join(', ') || t('בסיסיים', 'Basic')}</span></div></div>
    <p className="sub hint">{t('Form היא יומן וכלי תכנון. היא לא תחליף לייעוץ רפואי או תזונתי.', 'Form is a log and a planning tool. It doesn’t replace medical or dietary advice.')} <Link className="txt" to="/science">{t('מקורות מחקריים', 'Research sources')}</Link></p>
    <Section title={t('מקורות ורישיונות', 'Sources and licences')}><div className="list">{LICENCES.map(([n, l, w, u]) => <a key={n} href={u} target="_blank" rel="noreferrer"><span className="grow"><span className="b">{two(n)}</span><span className="cap" style={{ display: 'block' }}>{two(w)} · <bdi dir="ltr">{l}</bdi></span></span><ExternalLink size={16} className="chev" aria-label={t('נפתח באתר חיצוני', 'Opens an external site')} /></a>)}</div><Foot>{t('נתוני Open Food Facts זמינים תחת רישיון Open Database License.', 'Open Food Facts data is available under the Open Database License.')} <a className="txt" href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">ODbL</a></Foot></Section>
  </Page>;
}
