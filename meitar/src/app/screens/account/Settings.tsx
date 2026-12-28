import { type ReactNode, Suspense, lazy } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router';
import { useApp } from '../../lib/app';
import { getLang, t, tl } from '../../lib/i18n';
import { useSync } from '../../lib/hooks';
import { EXP, GOAL } from '../../lib/names';
import { Forward, Page, Section } from '../../ui/kit';
import { iso } from '../../ui/bidi';
import { Announcement } from './Announcement';
import { SyncWord } from './SyncWord';
import './account.css';

const P = lazy(() => import('./Personal')); const D = lazy(() => import('./Device')); const A = lazy(() => import('./Account'));

const Item = ({ to, label, value }: { to: string; label: string; value?: ReactNode }) => <Link to={to}><span className="grow">{label}</span>{value !== undefined && <span className="value">{value}</span>}<Forward /></Link>;

function Index() {
  const { account, profile: p, prefs } = useApp(); const sync = useSync(); const on = Object.values(prefs.notify).filter(Boolean).length; const personal = Object.keys(p?.principles ?? {}).length;
  return <Page title={t('הגדרות', 'Settings')} back="/">
    <Announcement />
    <div className="list">{account ? <Link to="/settings/account" style={{ minHeight: 74 }}><span className="grow"><span className="b" style={{ display: 'block', fontSize: '1.1rem' }}>{account.name}</span><SyncWord s={sync} /></span><Forward /></Link> : <Link to="/settings/account" style={{ minHeight: 74 }}><span className="grow"><span className="b" style={{ display: 'block' }}>{t('בלי חשבון', 'No account')}</span><span className="cap">{t('הנתונים קיימים רק במכשיר הזה', 'Your data exists only on this device')}</span></span><span className="acc b">{t('יצירת חשבון', 'Sign up')}</span><Forward /></Link>}</div>
    <Section title={t('האימון שלי', 'My training')}><div className="list">
      <Item to="/settings/profile" label={t('פרטים אישיים', 'Personal details')} value={p?.name} />
      <Item to="/settings/goals" label={t('מטרות', 'Goals')} value={p?.goals.slice(0, 2).map((g) => tl(GOAL[g])).join(', ')} />
      <Item to="/settings/schedule" label={t('ניסיון ולוח זמנים', 'Experience and schedule')} value={p && iso(t(`${p.daysPerWeek} בשבוע · ${tl(EXP[p.experience])}`, `${p.daysPerWeek} a week · ${tl(EXP[p.experience])}`))} />
      <Item to="/settings/equipment" label={t('ציוד וחדרי כושר', 'Equipment and gyms')} value={p?.equipment.length} />
      <Item to="/settings/limitations" label={t('מגבלות', 'Limitations')} value={p?.limitations.length || t('אין', 'None')} />
      <Item to="/settings/exercises" label={t('תרגילים אהובים ולא רצויים', 'Favourites and dislikes')} value={(p?.favorites.length ?? 0) + (p?.dislikes.length ?? 0) || undefined} />
      <Item to="/settings/principles" label={t('עקרונות האימון', 'Training principles')} value={personal ? t(`${personal} אישיים`, `${personal} personal`) : t('לפי המטרה', 'By goal')} />
    </div></Section>
    <Section title={t('האפליקציה', 'App')}><div className="list">
      <Item to="/settings/app" label={t('שפה, מסך הבית וטיימר', 'Language, home screen and timer')} value={`${getLang() === 'he' ? 'עברית' : 'English'} · ${prefs.units === 'kg' ? t('ק״ג', 'kg') : 'lb'}`} />
      <Item to="/settings/notifications" label={t('התראות', 'Notifications')} value={on ? on : t('כבויות', 'Off')} />
      <Item to="/settings/install" label={t('התקנה במסך הבית', 'Add to Home Screen')} />
    </div></Section>
    <Section title={t('נתונים ופרטיות', 'Data and privacy')}><div className="list">
      <Item to="/settings/ai" label={t('מאמן ובינה מלאכותית', 'Coach and AI')} value={prefs.aiConsent || prefs.photoConsent ? t('פעיל', 'On') : t('כבוי', 'Off')} />
      <Item to="/settings/data" label={t('גיבוי, שחזור וייצוא', 'Backup, restore and export')} />
    </div></Section>
    <Section title={t('עוד', 'More')}><div className="list">
      <Item to="/friends" label={t('חברים ושיתוף', 'Friends and sharing')} />
      {account?.role === 'admin' && <Item to="/admin" label={t('ניהול האפליקציה', 'Administration')} />}
      <Item to="/science" label={t('המחקר מאחורי ההמלצות', 'The research behind the advice')} />
      <Item to="/settings/about" label={t('אודות ורישיונות', 'About and licences')} value={<bdi dir="ltr">{__APP_VERSION__}</bdi>} />
    </div></Section>
  </Page>;
}
export default function Settings() {
  return <Suspense fallback={<main className="page" aria-busy="true" />}><Routes>
    <Route index element={<Index />} />
    {(['profile', 'goals', 'schedule', 'equipment', 'limitations', 'exercises', 'principles'] as const).map((s) => <Route key={s} path={s} element={<P screen={s} />} />)}
    {(['app', 'notifications', 'ai', 'install', 'about'] as const).map((s) => <Route key={s} path={s} element={<D screen={s} />} />)}
    {(['account', 'data', 'conflicts'] as const).map((s) => <Route key={s} path={s} element={<A screen={s} />} />)}
    <Route path="*" element={<Navigate to="/settings" replace />} />
  </Routes></Suspense>;
}
