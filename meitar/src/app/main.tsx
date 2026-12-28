import { Component, type ErrorInfo, type ReactNode, StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { PRIVATE, restart } from './lib/host';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { ChartNoAxesColumn, Dumbbell, House, MessageCircle, UtensilsCrossed } from 'lucide-react';
import { Workbox } from 'workbox-window';
import './styles.css';
import { AppProvider, finishLeaving, useApp } from './lib/app';
import { getKv, onWrite, setKv } from './lib/db';
import { report, watchErrors } from './lib/errors';
import { clock, getLang, t } from './lib/i18n';
import { useRest } from './lib/rest-timer';
import { activeSession } from './lib/training';
import { useLiveQuery } from 'dexie-react-hooks';
import { localName } from '../shared/engine/planner';
import { refreshInsights } from './lib/insights';
import { pushWakeups } from './lib/notify';
import { toDate } from '../shared/engine/util';
import { Num, Toaster, toast } from './ui/kit';
import Today from './screens/Today';
import Workout from './screens/Workout';

const Onboarding = lazy(() => import('./screens/Onboarding')), Training = lazy(() => import('./screens/training')), Exercise = lazy(() => import('./screens/training/Exercise')), Nutrition = lazy(() => import('./screens/nutrition')), Progress = lazy(() => import('./screens/progress')), Recovery = lazy(() => import('./screens/recovery')), Coach = lazy(() => import('./coach')),
  Science = lazy(() => import('./screens/Science')), Recommendations = lazy(() => import('./screens/Recommendations')), History = lazy(() => import('./screens/History')), SessionPage = lazy(() => import('./screens/SessionSummary')),
  Auth = lazy(() => import('./screens/account/Auth')), Settings = lazy(() => import('./screens/account/Settings')), Friends = lazy(() => import('./screens/account/Friends')), Admin = lazy(() => import('./screens/account/Admin')), Landing = lazy(() => import('./screens/account/Landing'));

class Boundary extends Component<{ children: ReactNode; path: string }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: Error, _: ErrorInfo) { report(e, this.props.path); console.error(e); }
  componentDidUpdate(p: { path: string }) { if (p.path !== this.props.path && this.state.bad) this.setState({ bad: false }); }
  render() { return this.state.bad ? <main className="fatal"><h1>{t('המסך הזה נתקע', 'This screen crashed')}</h1><p>{t('הנתונים שלך שמורים במכשיר ולא נפגעו.', 'Your data is saved on this device and is not affected.')}</p><button className="btn primary" onClick={restart}>{t('למסך הבית', 'Go home')}</button></main> : this.props.children; }
}
function Tabs() {
  const { prefs } = useApp(); const items = [['/', t('היום', 'Today'), House], ...(prefs.modules.training !== false ? [['/training', t('אימונים', 'Training'), Dumbbell] as const] : []), ...(prefs.modules.nutrition ? [['/nutrition', t('תזונה', 'Food'), UtensilsCrossed] as const] : []), ['/progress', t('התקדמות', 'Progress'), ChartNoAxesColumn], ['/coach', t('מאמן', 'Coach'), MessageCircle]] as const;
  return <nav className="tabs" aria-label={t('ניווט ראשי', 'Main')}>{items.map(([to, label, I]) => <NavLink key={to} to={to} end={to === '/'}><I size={22} aria-hidden /><span>{label}</span></NavLink>)}</nav>;
}
/** A running workout stays one tap away on every screen. */
function ActiveBar() {
  const s = useLiveQuery(activeSession); const { rest, left, done } = useRest(); const nav = useNavigate(); if (!s) return null;
  return <button className="active-bar" onClick={() => nav('/workout')}><span className="bead now done" aria-hidden /><span className="grow trunc b">{localName(s.name, getLang())}</span>{rest && !done ? <span>{t('מנוחה', 'Rest')} <Num>{clock(Math.ceil(left))}</Num></span> : <span>{t('להמשיך', 'Continue')}</span>}</button>;
}
const NEEDS_SERVER = /^\/(login|register|recover|friends|admin|i\/|s\/)/;
const OPEN = /^\/(welcome|login|register|recover|i\/|s\/|settings\/(data|app|ai|account))/, BARE = /^\/(welcome|login|register|recover|i\/|s\/|workout)/;
function Shell() {
  const { profile } = useApp(); const { pathname } = useLocation(); const nav = useNavigate(); const ready = !!profile?.onboardedAt;
  useEffect(() => { const f = (e: MessageEvent) => { const go = (e.data as { go?: string } | null)?.go; if (typeof go === 'string' && go.startsWith('/')) nav(go); }; navigator.serviceWorker?.addEventListener('message', f); return () => navigator.serviceWorker?.removeEventListener('message', f); }, [nav]);
  useEffect(() => { void finishLeaving().then((done) => { if (!done) toast(t('ההתנתקות תושלם כשיחזור החיבור. עד אז לא כדאי למסור את המכשיר.', 'Signing out finishes when the connection is back. Until then, don’t hand this device over.')); }); }, []);
  useEffect(() => {
    if (!ready) return; const daily = async () => { const d = toDate(Date.now()); if ((await getKv('insightsDay')) !== d) { await setKv('insightsDay', d); await refreshInsights(); } }; void daily(); void pushWakeups();
    const v = () => { if (!document.hidden) void daily(); }; document.addEventListener('visibilitychange', v); const off = onWrite(() => void pushWakeups()); return () => { document.removeEventListener('visibilitychange', v); off(); };
  }, [ready]);
  if (PRIVATE && NEEDS_SERVER.test(pathname)) return <main className="fatal"><h1>{t('לא זמין בגרסה הפרטית', 'Not in the private copy')}</h1><p>{t('חשבון, חיפוש ברשת, AI ושיתוף צריכים שרת, ועוד לא פורסם אחד. כל השאר עובד, והנתונים נשמרים בדפדפן הזה בלבד.', 'Accounts, online search, AI and sharing need a server, and none is published yet. Everything else works, and your data stays in this browser only.')}</p><button className="btn primary" onClick={() => nav(-1)}>{t('חזרה', 'Back')}</button></main>;
  if (!ready && !OPEN.test(pathname)) return <Navigate to="/welcome" replace />;
  return <><Boundary path={pathname}><Suspense fallback={<main className="page" aria-busy="true" />}><Routes>
    <Route path="/" element={<Today />} /><Route path="/workout" element={<Workout />} /><Route path="/welcome" element={<Onboarding />} />
    <Route path="/training/*" element={<Training />} /><Route path="/exercise/:id" element={<Exercise />} /><Route path="/history" element={<History />} /><Route path="/session/:id" element={<SessionPage />} />
    <Route path="/nutrition/*" element={<Nutrition />} /><Route path="/progress/*" element={<Progress />} /><Route path="/recovery/*" element={<Recovery />} /><Route path="/coach" element={<Coach />} />
    <Route path="/recommendations" element={<Recommendations />} /><Route path="/science/:id?" element={<Science />} />
    <Route path="/login" element={<Auth mode="login" />} /><Route path="/register" element={<Auth mode="register" />} /><Route path="/recover" element={<Auth mode="recover" />} /><Route path="/i/:code" element={<Landing kind="invite" />} /><Route path="/s/:code" element={<Landing kind="share" />} />
    <Route path="/settings/*" element={<Settings />} /><Route path="/friends" element={<Friends />} /><Route path="/admin/*" element={<Admin />} />
    <Route path="*" element={<Navigate to="/" replace />} /></Routes></Suspense></Boundary>
    {ready && !BARE.test(pathname) && <>{pathname !== '/' && pathname !== '/coach' && <ActiveBar />}<Tabs /></>}{pathname !== '/workout' && <Toaster />}</>;
}
function Updates() {
  const [wb, setWb] = useState<Workbox | null>(null);
  useEffect(() => { if (PRIVATE || !import.meta.env.PROD || !('serviceWorker' in navigator)) return; const w = new Workbox('/sw.js'); w.addEventListener('waiting', () => setWb(w)); void w.register(); const i = setInterval(() => void w.update().catch(() => {}), 3_600_000); return () => clearInterval(i); }, []);
  // Never reload under someone's fingers: the new version waits for a tap.
  useEffect(() => { if (wb) toast(t('יש גרסה חדשה', 'A new version is ready'), () => { wb.addEventListener('controlling', () => location.reload()); void navigator.serviceWorker.getRegistration().then((r) => r?.waiting?.postMessage('skipWaiting')); }, t('עדכון', 'Update')); }, [wb]);
  return null;
}
const Router = PRIVATE ? MemoryRouter : BrowserRouter;
document.documentElement.dataset.theme = localStorage.getItem('meitar.theme') ?? 'dark'; watchErrors();
createRoot(document.getElementById('root')!).render(<StrictMode><AppProvider><Router><Shell /><Updates /></Router></AppProvider></StrictMode>);
