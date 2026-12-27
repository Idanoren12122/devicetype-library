import { useState } from 'react';
import { Link } from 'react-router';
import { useApp } from '../../lib/app';
import { t } from '../../lib/i18n';
import { Sheet } from '../../ui/kit';

/** Asked at the moment it is needed, once. Nothing is sent before "agree". */
export function ConsentSheet({ kind, open, onClose, onAgree }: { kind: 'photo' | 'text'; open: boolean; onClose: () => void; onAgree: () => void }) {
  const { setPrefs } = useApp(); const [busy, setBusy] = useState(false); const photo = kind === 'photo';
  return <Sheet open={open} onClose={onClose} title={photo ? t('לשלוח את התמונה לניתוח?', 'Send the photo for analysis?') : t('לשלוח את הטקסט לפענוח?', 'Send the text to be read?')}>
    <dl className="stack n-consent">
      <div><dt className="b">{t('מה נשלח', 'What is sent')}</dt><dd>{photo ? t('התמונה וההערה שכתבת. המיקום ופרטי המצלמה נמחקים ממנה במכשיר לפני השליחה.', 'The photo and the note you wrote. Location and camera details are removed on this device first.') : t('רק הטקסט שכתבת עכשיו. לא היומן ולא הפרופיל.', 'Only the text you just wrote. Not your diary or profile.')}</dd></div>
      <div><dt className="b">{t('למי', 'To whom')}</dt><dd>{t('לשרת של Meitar, וממנו לחברת Anthropic, שמפעילה את מודל Claude.', 'To the Meitar server, and from there to Anthropic, which runs the Claude model.')}</dd></div>
      <div><dt className="b">{t('מה נשמר', 'What is kept')}</dt><dd>{photo ? t('התמונה לא נשמרת אצלנו. התוצאה נשמרת ביומן שלך. Anthropic עשויה להחזיק את המידע לזמן מוגבל לפי התנאים שלה.', 'We do not keep the photo. The result is kept in your diary. Anthropic may hold the data for a limited time under its own terms.') : t('הטקסט לא נשמר אצלנו. Anthropic עשויה להחזיק אותו לזמן מוגבל לפי התנאים שלה.', 'We do not keep the text. Anthropic may hold it for a limited time under its own terms.')}</dd></div>
    </dl>
    <button className="btn primary block" disabled={busy} onClick={async () => { setBusy(true); await setPrefs(photo ? { photoConsent: true } : { aiConsent: true }); onAgree(); }}>{t('הסכמה ושליחה', 'Agree and send')}</button><button className="btn block" onClick={onClose}>{t('לא עכשיו', 'Not now')}</button>
    <p className="cap">{t('אפשר לבטל בכל רגע ב', 'You can withdraw this at any time in ')}<Link to="/settings/ai">{t('הגדרות', 'Settings')}</Link>.</p>
  </Sheet>;
}
