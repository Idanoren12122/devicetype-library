import type { Account } from '../../lib/app';
import { restart } from '../../lib/host';
import { readAccount, signIn, signOut } from '../../lib/app';
import { db, openDb } from '../../lib/db';
import { disableNotifications } from '../../lib/notify';
import { firstPull, holdSync } from '../../lib/sync';

const within = <T,>(ms: number, p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

/** Opens an account on this device. The data is fetched first, so nobody with a history is greeted as a new user. */
export async function enter(a: Account, isNew: boolean, adopt = isNew) {
  const before = readAccount();
  // A different person: the browser's push subscription must not keep serving the previous one.
  if (before && before.id !== a.id) { await disableNotifications().catch(() => {}); await markOwner('guest'); }
  if (!isNew) try { await within(15_000, firstPull(await openDb(a.id))); } catch { /* slow or offline: the app keeps syncing after it opens */ }
  await signIn(a, isNew, adopt); holdSync(false);
}
/** The service worker reads this to know whose reminders it may show. */
const markOwner = async (id: string) => { try { await (await caches.open('meitar-meta')).put('/account', new Response(id)); } catch { /* no cache storage */ } };
export async function leave(wipe: boolean) { await disableNotifications().catch(() => {}); await markOwner('guest'); await signOut(wipe); }
/** Guest data has no server copy: this really is the end of it. */
export async function wipeDevice() { await disableNotifications().catch(() => {}); await db().delete(); restart(); }

const INVITE = 'meitar.invite';
export const invite = { get: () => sessionStorage.getItem(INVITE) ?? '', set: (c: string) => sessionStorage.setItem(INVITE, c), clear: () => sessionStorage.removeItem(INVITE) };
