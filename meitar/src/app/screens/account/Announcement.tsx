import { useLiveQuery } from 'dexie-react-hooks';
import { X } from 'lucide-react';
import { useApp } from '../../lib/app';
import { getKv, setKv } from '../../lib/db';
import { t, tl } from '../../lib/i18n';
import './account.css';
/** The administrator's note to everyone. Quiet, dismissible once, and back only when its text changes. */
export function Announcement() {
  const { catalog } = useApp(); const a = catalog?.announcement; const key = a ? `${a.he}|${a.en}` : ''; const seen = useLiveQuery(async () => (await getKv<string>('announcementSeen')) ?? '');
  if (!a || seen === undefined || seen === key || !(a.he || a.en).trim()) return null;
  return <aside className="announce" aria-label={t('הודעה', 'Announcement')}><p>{tl(a) || a.he || a.en}</p><button className="icon-btn" aria-label={t('הסתרה', 'Dismiss')} onClick={() => void setKv('announcementSeen', key)}><X size={18} /></button></aside>;
}
