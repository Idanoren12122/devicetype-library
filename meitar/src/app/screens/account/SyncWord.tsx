import { t } from '../../lib/i18n';
import { type SyncState, syncWord } from '../../lib/sync';
export const syncText = (s: SyncState) => ({ synced: t('סונכרן', 'Synced'), device: s.status === 'syncing' && s.pending ? t('נשמר במכשיר, מסנכרן…', 'Saved on this device, syncing…') : t('נשמר במכשיר', 'Saved on this device'), attention: t('נדרש טיפול', 'Needs attention') })[syncWord(s)];
export const SyncWord = ({ s }: { s: SyncState }) => { const w = syncWord(s); return <span className={`cap ${w === 'attention' ? 'warn' : w === 'synced' ? 'good' : ''}`}>{syncText(s)}{w === 'device' && s.pending > 0 && ` · ${t(s.pending === 1 ? 'שינוי אחד ממתין' : `${s.pending} שינויים ממתינים`, `${s.pending} waiting`)}`}</span>; };
