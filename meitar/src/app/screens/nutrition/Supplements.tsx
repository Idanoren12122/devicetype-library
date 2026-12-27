import { useState } from 'react';
import { Link } from 'react-router';
import { Trash2, X } from 'lucide-react';
import { useAll, useApp } from '../../lib/app';
import { pushWakeups } from '../../lib/notify';
import { patch, put, remove, withoutId } from '../../lib/db';
import type { Supplement } from '../../../shared/model';
import { t } from '../../lib/i18n';
import { uid } from '../../lib/training';
import { Sheet, toast } from '../../ui/kit';

/** A private checklist. The amount is whatever the user writes; the app never suggests one. */
export function SupplementsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { prefs, setPrefs } = useApp(); const list = useAll('supplement'); const [name, setName] = useState(''); const [dose, setDose] = useState('');
  const remind = async (id: string, v: string | null) => { await patch('supplement', id, { remind: v }); if (v && !prefs.notify.supplement) await setPrefs({ notify: { ...prefs.notify, supplement: true } }); void pushWakeups(); };
  return <Sheet open={open} onClose={onClose} title={t('תוספים', 'Supplements')}>
    <p className="sub">{t('רשימת סימון אישית. מה לקחת וכמה, כדאי לברר עם רופא או תזונאי.', 'A personal checklist. What to take, and how much, is a question for a doctor or dietitian.')}</p>
    {!!list?.length && <div className="list">{list.map((s) => <div key={s.id} className="wrap"><span className="grow">{s.name}{s.dose && <span className="cap"> · {s.dose}</span>}</span><input type="checkbox" role="switch" className="switch" aria-label={t(`${s.name}: להציג ביומן`, `${s.name}: show in diary`)} checked={s.active} onChange={(e) => void patch('supplement', s.id, { active: e.target.checked })} /><button className="icon-btn" aria-label={t(`מחיקת ${s.name}`, `Delete ${s.name}`)} onClick={async () => { await remove('supplement', s.id); toast(t('נמחק', 'Deleted'), () => put('supplement', s.id, withoutId(s) as Supplement)); }}><Trash2 size={18} /></button>
      <span className="row between" style={{ flexBasis: '100%' }}><span className="sub">{t('תזכורת יומית', 'Daily reminder')}</span>{s.remind ? <span className="row" style={{ gap: 0 }}><input type="time" aria-label={t(`שעת התזכורת ל${s.name}`, `Reminder time for ${s.name}`)} value={s.remind} onChange={(e) => e.target.value && void remind(s.id, e.target.value)} /><button className="icon-btn" aria-label={t(`ביטול התזכורת ל${s.name}`, `Remove the reminder for ${s.name}`)} onClick={() => void remind(s.id, null)}><X size={18} /></button></span> : <button className="link" onClick={() => void remind(s.id, '09:00')}>{t('לקבוע שעה', 'Set a time')}</button>}</span></div>)}</div>}
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; await put('supplement', uid(), { name: name.trim(), dose: dose.trim(), active: true }); setName(''); setDose(''); }}><div className="n-two"><input className="input" maxLength={100} placeholder={t('שם', 'Name')} aria-label={t('שם התוסף', 'Supplement name')} value={name} onChange={(e) => setName(e.target.value)} /><input className="input" maxLength={60} placeholder={t('כמות (לא חובה)', 'Amount (optional)')} aria-label={t('כמות, לא חובה', 'Amount, optional')} value={dose} onChange={(e) => setDose(e.target.value)} /></div><button className="btn primary block" disabled={!name.trim()}>{t('הוספה לרשימה', 'Add to list')}</button></form>
    {list?.some((s) => s.remind) && <p className="cap">{t('ההתראה לא מזכירה את שם התוסף, ולא נשלחת אם הוא כבר סומן היום.', 'The alert doesn’t name the supplement, and isn’t sent once it is ticked off for the day.')} <Link to="/settings/notifications">{t('האם התראות פעילות כאן?', 'Are alerts on for this device?')}</Link></p>}
  </Sheet>;
}
