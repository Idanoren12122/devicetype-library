import type { NotifyKind, Prefs } from '../../shared/model';
import { addDays, fromDate, toDate, weekStart } from '../../shared/engine/util';
import { api } from './api';
import { all, byA, getKv, setKv } from './db';
import { loadPrefs, loadProfile, readAccount } from './app';

/** A wake-up the service worker turns into a notification. The text stays on the device; the server only learns the time. */
export interface Wakeup { at: number; kind: NotifyKind; he: string; en: string; url: string; ref?: string }
const at = (date: string, hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return fromDate(date) + ((h ?? 0) * 60 + (m ?? 0)) * 60_000; };

export async function plannedWakeups(p: Prefs, now = Date.now()): Promise<Wakeup[]> {
  const out: Wakeup[] = []; const today = toDate(now); const profile = await loadProfile(); const n = p.notify; const T = p.notifyTimes;
  const rest = await getKv<{ endsAt: number; pausedLeft: number | null; fired: boolean }>('rest');
  if (n.rest && rest && rest.pausedLeft === null && rest.endsAt > now) out.push({ at: rest.endsAt, kind: 'rest', he: 'המנוחה הסתיימה', en: 'Rest is over', url: '/workout' });
  const sleptToday = (await byA('sleep', today)).length > 0, ateToday = (await byA('meal', today)).length > 0, trainedToday = (await byA('session', today)).length > 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i); const wd = new Date(fromDate(d)).getDay();
    if (n.workout && profile.preferredDays.includes(wd) && !(i === 0 && trainedToday)) out.push({ at: at(d, T.workout), kind: 'workout', he: 'האימון הבא מוכן', en: 'Your next workout is ready', url: '/' });
    if (n.sleep && p.modules.recovery && !(i === 0 && sleptToday)) out.push({ at: at(d, T.sleep), kind: 'sleep', he: 'כמה ישנת?', en: 'How long did you sleep?', url: '/recovery' });
    if (n.nutrition && p.modules.nutrition && !(i === 0 && ateToday)) out.push({ at: at(d, T.nutrition), kind: 'nutrition', he: 'עוד לא תועד אוכל היום', en: 'No food logged yet today', url: '/nutrition' });
    if (n.water && p.modules.nutrition) for (const x of T.water) out.push({ at: at(d, x), kind: 'water', he: 'זמן לשתות', en: 'Time for some water', url: '/nutrition' });
    if (n.weekly && wd === T.weeklyDay) out.push({ at: at(d, T.weekly), kind: 'weekly', he: 'הסיכום השבועי מוכן', en: 'Your weekly summary is ready', url: '/progress' });
  }
  // Insight alerts: at most one per day, only when something real is open.
  const open = (await all('recommendation')).filter((r) => r.status === 'open'); const map = { load_increase: 'load_increase', plateau: 'trend', muscle_gap: 'muscle_gap', recovery: 'recovery' } as const;
  const hit = open.find((r) => r.kind in map && n[map[r.kind as keyof typeof map]]); const sent = (await getKv<string[]>('notified')) ?? [];
  if (hit && !sent.includes(hit.id)) { const when = at(addDays(today, 1), T.workout); out.push({ at: when - 3_600_000, kind: map[hit.kind as keyof typeof map], he: hit.title.he, en: hit.title.en, url: '/recommendations', ref: hit.id }); }
  return out.filter((w) => w.at > now).sort((a, b) => a.at - b.at).slice(0, 60);
}
let queued: ReturnType<typeof setTimeout> | undefined;
/** Stores the plan for the service worker and tells the server when to wake us. */
export async function pushWakeups() {
  clearTimeout(queued);
  queued = setTimeout(() => void (async () => {
    const p = await loadPrefs(); const list = await plannedWakeups(p); await setKv('wakeups', list); await setKv('lang', p.lang);
    if (readAccount() && (await getKv('pushOn'))) try { await api('/push/schedule', { method: 'PUT', body: { at: list.map((w) => w.at) } }); } catch { /* retried on the next change */ }
  })(), 300);
}
const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export type PushResult = 'on' | 'denied' | 'unsupported' | 'needs_install' | 'needs_account' | 'local_only' | 'failed';
export async function enableNotifications(serverPush: boolean): Promise<PushResult> {
  const ios = /iPhone|iPad/.test(navigator.userAgent); const standalone = matchMedia('(display-mode: standalone)').matches;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return ios && !standalone ? 'needs_install' : 'unsupported';
  if ((await Notification.requestPermission()) !== 'granted') return 'denied';
  if (!serverPush) return 'local_only'; if (!readAccount()) return 'needs_account';
  try {
    const reg = await navigator.serviceWorker.ready; const { key } = await api<{ key: string }>('/push/key');
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }));
    await api('/push/subscription', { body: sub.toJSON() }); await setKv('pushOn', true); await pushWakeups(); return 'on';
  } catch { return 'failed'; }
}
export const thisWeek = () => weekStart(toDate(Date.now()));
