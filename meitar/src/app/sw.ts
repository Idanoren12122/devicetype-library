import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import type { Wakeup } from './lib/notify';
import { inQuiet, type Quiet } from './lib/quiet';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };
precacheAndRoute(self.__WB_MANIFEST); cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') void self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const req = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** Reads the local plan. Pushes carry no payload, so nothing about the user passes through Apple or Google. */
async function due(): Promise<{ hit: Wakeup | null; lang: string; quiet?: boolean }> {
  const account = await (await caches.open('meitar-meta')).match('/account').then((r) => r?.text()) ?? 'guest'; const name = `meitar-${account}`;
  if (indexedDB.databases && !(await indexedDB.databases()).some((d) => d.name === name)) return { hit: null, lang: 'he' };
  const db = await req(indexedDB.open(name));
  try {
    const s = db.transaction('kv', 'readwrite').objectStore('kv'); const list = ((await req(s.get('wakeups')))?.v ?? []) as Wakeup[]; const lang = ((await req(s.get('lang')))?.v ?? 'he') as string; const now = Date.now(); const quiet = inQuiet(now, (await req(s.get('quiet')))?.v as Quiet | undefined);
    const hit = list.filter((w) => w.at <= now + 60_000 && w.at > now - 30 * 60_000).sort((a, b) => b.at - a.at)[0] ?? null;
    if (hit) { s.put({ k: 'wakeups', v: list.filter((w) => w.at > hit.at) }); if (hit.ref) { const n = ((await req(s.get('notified')))?.v ?? []) as string[]; s.put({ k: 'notified', v: [...n, hit.ref].slice(-200) }); } }
    return { hit, lang, quiet };
  } finally { db.close(); }
}
self.addEventListener('push', (e) => e.waitUntil((async () => {
  const { hit, lang, quiet } = await due().catch(() => ({ hit: null, lang: 'he', quiet: false })); const he = lang === 'he';
  // A push must always show something, or iOS cancels the subscription. One that is delivered late, into quiet hours, stays silent.
  await self.registration.showNotification(hit ? (he ? hit.he : hit.en) : 'Meitar', { body: hit?.kind === 'rest' ? (he ? 'אפשר להתחיל כשמרגישים מוכנים.' : 'Start when you feel ready.') : hit ? '' : he ? 'יש עדכון באפליקציה' : 'There is an update in the app', silent: !!quiet && hit?.kind !== 'rest', tag: hit?.kind ?? 'general', icon: '/icon-192.png', badge: '/icon-192.png', dir: he ? 'rtl' : 'ltr', lang, data: { url: hit?.url ?? '/' } });
})()));
self.addEventListener('notificationclick', (e) => { e.notification.close(); const url = (e.notification.data as { url?: string })?.url ?? '/'; e.waitUntil((async () => { const c = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0]; if (c) { await c.focus(); c.postMessage({ go: url }); } else await self.clients.openWindow(url); })()); });
