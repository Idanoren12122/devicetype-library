import { useEffect, useState } from 'react';
import { PRIVATE } from '../lib/host';
import { Share, SquarePlus, X } from 'lucide-react';
import { t } from '../lib/i18n';
interface BIP extends Event { prompt: () => Promise<void> }
let deferred: BIP | null = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIP; });
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const onIos = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const Steps = () => <ol className="stack-s sub"><li className="row"><Share size={18} aria-hidden />{t('בספארי, ללחוץ על כפתור השיתוף', 'In Safari, tap the Share button')}</li><li className="row"><SquarePlus size={18} aria-hidden />{t('לבחור ״הוספה למסך הבית״', 'Choose “Add to Home Screen”')}</li></ol>;
/** On the first setup step, where it still saves answering everything twice. */
export const InstallFirst = () => (PRIVATE || isStandalone() || !onIos() ? null : <details className="note"><summary className="b">{t('באייפון כדאי להוסיף קודם למסך הבית', 'On iPhone, add it to the Home Screen first')}</summary><div className="stack-s"><p className="sub">{t('בלי חשבון, מה שממלאים כאן בספארי לא עובר לאפליקציה שבמסך הבית.', 'Without an account, what you fill in here in Safari does not carry over to the app on the Home Screen.')}</p><Steps /></div></details>);
const KEY = 'meitar.install.hidden';
/** Shown before data piles up: on iOS Safari and the installed app keep separate storage. */
export function InstallHint({ always }: { always?: boolean }) {
  const [hidden, setHidden] = useState(() => !always && (isStandalone() || localStorage.getItem(KEY) === '1')); const [can, setCan] = useState(!!deferred); const ios = onIos();
  useEffect(() => { const f = () => setCan(true); addEventListener('beforeinstallprompt', f); return () => removeEventListener('beforeinstallprompt', f); }, []);
  if (PRIVATE || hidden || (!always && !ios && !can)) return null;
  return <section className="card stack"><div className="row between"><h2 className="h3">{t('להוסיף למסך הבית', 'Add to Home Screen')}</h2>{!always && <button className="icon-btn" style={{ marginBlock: -10, marginInlineEnd: -10 }} aria-label={t('הסתרה', 'Dismiss')} onClick={() => { localStorage.setItem(KEY, '1'); setHidden(true); }}><X size={18} /></button>}</div>
    {isStandalone() ? <p className="sub">{t('האפליקציה כבר מותקנת.', 'Already installed.')}</p> : can && !ios ? <button className="btn primary" onClick={() => void deferred?.prompt()}>{t('התקנה', 'Install')}</button>
      : <><p className="sub">{t('כך היא נפתחת במסך מלא, שומרת נתונים טוב יותר ויכולה לשלוח התראות.', 'It opens full screen, keeps your data safer and can send notifications.')}</p><Steps /><p className="cap">{t('בלי חשבון, מה שתועד בספארי לא עובר לאפליקציה המותקנת. כדאי להתקין לפני האימון הראשון או להירשם.', 'Without an account, data logged in Safari doesn’t carry over. Install before your first workout, or sign up.')}</p></>}
  </section>;
}
