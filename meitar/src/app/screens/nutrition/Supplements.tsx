import { useState } from 'react';
import { Link } from 'react-router';
import { Trash2 } from 'lucide-react';
import { useAll } from '../../lib/app';
import { patch, put, remove, withoutId } from '../../lib/db';
import type { Supplement } from '../../../shared/model';
import { t } from '../../lib/i18n';
import { uid } from '../../lib/training';
import { Sheet, toast } from '../../ui/kit';

/** A private checklist. The amount is whatever the user writes; the app never suggests one. */
export function SupplementsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useAll('supplement'); const [name, setName] = useState(''); const [dose, setDose] = useState('');
  return <Sheet open={open} onClose={onClose} title={t('תוספים', 'Supplements')}>
    <p className="sub">{t('רשימת סימון אישית. מה לקחת וכמה, כדאי לברר עם רופא או תזונאי.', 'A personal checklist. What to take, and how much, is a question for a doctor or dietitian.')}</p>
    {!!list?.length && <div className="list">{list.map((s) => <div key={s.id}><span className="grow">{s.name}{s.dose && <span className="cap"> · {s.dose}</span>}</span><input type="checkbox" role="switch" className="switch" aria-label={t(`${s.name}: להציג ביומן`, `${s.name}: show in diary`)} checked={s.active} onChange={(e) => void patch('supplement', s.id, { active: e.target.checked })} /><button className="icon-btn" aria-label={t(`מחיקת ${s.name}`, `Delete ${s.name}`)} onClick={async () => { await remove('supplement', s.id); toast(t('נמחק', 'Deleted'), () => put('supplement', s.id, withoutId(s) as Supplement)); }}><Trash2 size={18} /></button></div>)}</div>}
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; await put('supplement', uid(), { name: name.trim(), dose: dose.trim(), active: true }); setName(''); setDose(''); }}><div className="n-two"><input className="input" maxLength={100} placeholder={t('שם', 'Name')} aria-label={t('שם התוסף', 'Supplement name')} value={name} onChange={(e) => setName(e.target.value)} /><input className="input" maxLength={60} placeholder={t('כמות (לא חובה)', 'Amount (optional)')} aria-label={t('כמות, לא חובה', 'Amount, optional')} value={dose} onChange={(e) => setDose(e.target.value)} /></div><button className="btn primary block" disabled={!name.trim()}>{t('הוספה לרשימה', 'Add to list')}</button></form>
    <Link className="link" to="/settings">{t('תזכורות מוגדרות בהגדרות', 'Reminders are in Settings')}</Link>
  </Sheet>;
}
