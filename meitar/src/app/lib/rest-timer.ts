import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getKv, setKv } from './db';
import { loadPrefs } from './app';
import { pushWakeups } from './notify';
import { t } from './i18n';

/** Timestamps, not ticks: iOS suspends timers, so remaining time is always derived from the clock. */
export interface Rest { startedAt: number; endsAt: number; target: number; pausedLeft: number | null; fired: boolean }
const restRow = (sec: number): Rest => { const now = Date.now(); return { startedAt: now, endsAt: now + sec * 1000, target: sec, pausedLeft: null, fired: false }; };
/** Saves a set and the rest that follows it in one step: an app closed right after the tap keeps both, or neither. `sec` null ends any running rest. */
export async function saveWithRest(save: () => Promise<unknown>, sec: number | null) {
  if (sec) unlockAudio(); const d = db(); let changed = false;
  await d.transaction('rw', d.rec, d.kv, async () => { await save(); if (sec) { await setKv('rest', restRow(sec)); changed = true; } else if (await getKv('rest')) { await setKv('rest', null); changed = true; } });
  if (changed) void pushWakeups();
}
export const stopRest = async () => { if (await getKv('rest')) { await setKv('rest', null); void pushWakeups(); } };
/** Ends the rest and marks the start of the next set, so actual rest is measured rather than estimated. */
export const beginSet = async () => { await setKv('setStart', Date.now()); await stopRest(); };
export const adjustRest = async (d: number) => { const r = await getKv<Rest>('rest'); if (!r) return; if (r.pausedLeft !== null) await setKv('rest', { ...r, pausedLeft: Math.max(0, r.pausedLeft + d), target: Math.max(0, r.target + d) }); else { const endsAt = Math.max(Date.now(), r.endsAt + d * 1000); await setKv('rest', { ...r, endsAt, target: Math.max(0, r.target + d), fired: r.fired && endsAt <= Date.now() }); } void pushWakeups(); };
export const togglePause = async () => { const r = await getKv<Rest>('rest'); if (!r) return; const now = Date.now(); await setKv('rest', r.pausedLeft === null ? { ...r, pausedLeft: Math.max(0, (r.endsAt - now) / 1000) } : { ...r, endsAt: now + r.pausedLeft * 1000, pausedLeft: null }); void pushWakeups(); };

let ctx: AudioContext | null = null;
function unlockAudio() { try { ctx ??= new AudioContext(); if (ctx.state !== 'running') void ctx.resume(); } catch { /* no audio available */ } }
function chime() { if (!ctx) return; const n = ctx.currentTime; [[660, 0], [880, 0.16]].forEach(([f, d]) => { const o = ctx!.createOscillator(), g = ctx!.createGain(); o.frequency.value = f!; g.gain.setValueAtTime(0.0001, n + d!); g.gain.exponentialRampToValueAtTime(0.3, n + d! + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, n + d! + 0.45); o.connect(g).connect(ctx!.destination); o.start(n + d!); o.stop(n + d! + 0.5); }); }

export function useRest() {
  const rest = useLiveQuery(() => getKv<Rest>('rest')) ?? null; const [, tick] = useState(0);
  const running = !!rest && rest.pausedLeft === null;
  useEffect(() => { if (!running) return; const i = setInterval(() => tick((x) => x + 1), 250); const v = () => tick((x) => x + 1); document.addEventListener('visibilitychange', v); return () => { clearInterval(i); document.removeEventListener('visibilitychange', v); }; }, [running]);
  const left = rest ? (rest.pausedLeft ?? (rest.endsAt - Date.now()) / 1000) : 0; const done = running && left <= 0;
  useEffect(() => {
    if (!done || !rest || rest.fired) return;
    void (async () => {
      await setKv('rest', { ...rest, fired: true }); if (Date.now() - rest.endsAt > 60_000) return; const p = await loadPrefs(); if (p.restSound) chime(); navigator.vibrate?.([120, 60, 120]);
      if (document.hidden && p.notify.rest && 'Notification' in window && Notification.permission === 'granted') (await navigator.serviceWorker?.getRegistration())?.showNotification(t('המנוחה הסתיימה', 'Rest is over'), { body: t('אפשר להתחיל כשמרגישים מוכנים.', 'Start when you feel ready.'), tag: 'rest', icon: '/icon-192.png' }).catch(() => {});
    })();
  }, [done, rest]);
  return { rest, left, done, elapsed: rest ? (Date.now() - rest.startedAt) / 1000 : 0 };
}
/** Keeps the screen on during a workout where supported (iOS 18.4+ when installed). */
export function useWakeLock() { useEffect(() => { let l: WakeLockSentinel | null = null; let off = false; const get = async () => { try { if (!document.hidden) { l = await navigator.wakeLock?.request('screen'); if (off) void l?.release(); } } catch { /* low power mode or unsupported */ } }; void get(); document.addEventListener('visibilitychange', get); return () => { off = true; document.removeEventListener('visibilitychange', get); void l?.release(); }; }, []); }
