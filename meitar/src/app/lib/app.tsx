import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Catalog, Entity, EntityType, Exercise, LibraryExercise, Prefs, Profile, Session, SetLog, WithId } from '../../shared/model';
import { EXERCISES } from '../../shared/content/exercises';
import type { Alias } from '../../shared/engine/parse';
import { setPublished } from '../../shared/engine/defaults';
import { ApiError, api } from './api';
import { all, byA, db, get, getKv, onWriteFailed, openDb, patch, put, setKv } from './db';
import { setLocale, t } from './i18n';
import { startSync } from './sync';
import { toast } from '../ui/kit';

export interface Account { id: string; username: string; name: string; role: 'user' | 'admin' }
export interface Features { ai: boolean; usda: boolean; push: boolean }

export const DEFAULT_PREFS: Prefs = {
  lang: 'he', units: 'kg', theme: 'dark', restAutoStart: true, restSound: true, modules: { nutrition: true, recovery: true }, notify: { rest: true },
  notifyTimes: { workout: '17:00', nutrition: '20:30', sleep: '08:30', water: ['12:00', '16:00'], weeklyDay: 6, weekly: '19:00' },
  aiConsent: false, photoConsent: false, hideCalories: false, quiet: { on: true, from: '22:30', to: '07:00' }, aiShare: { nutrition: true, recovery: true, body: true, limitations: true },
};
export const DEFAULT_PROFILE: Profile = {
  name: '', birthDate: null, sex: 'unspecified', heightCm: null, experience: 'beginner', goals: ['hypertrophy'], muscleGoals: {}, exerciseGoals: {}, daysPerWeek: 3, sessionMinutes: 60, preferredDays: [],
  equipment: ['machine', 'cable', 'barbell', 'dumbbell', 'smith', 'plate_loaded', 'bench', 'pullup_bar', 'bodyweight'], gymId: null, priorityMuscles: [], limitations: [], favorites: [], dislikes: [],
  activity: 'light', bodyGoal: 'maintain', diet: [], principles: {}, onboardedAt: null, care: [],
  movement: { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null },
};

const browserLang = () => (navigator.language.startsWith('en') ? 'en' : 'he') as Prefs['lang'];
const ACCOUNT_KEY = 'meitar.account', LEAVING = 'meitar.leaving';
export const readAccount = (): Account | null => { try { return JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as Account | null; } catch { return null; } };

/** Kept with the guest's database: what belongs to the server connection, to this browser's notifications, or to no account in particular. */
const STAYS = new Set(['cursor', 'syncedAt', 'skippedAt', 'rejected', 'pushOn', 'wakeups', 'notified', 'lang', 'quiet', 'features', 'catalog', 'pendingRecovery', 'insightsDay']);
/** About the open workout, and about the person's plan. */
const OF_WORKOUT = new Set(['rest', 'setStart', 'nextLoad', 'warmSkip', 'focus']), OF_PLAN = new Set(['calibrationHold', 'coach.week']);
/** Moves on-device work into the account that was just created or signed in to. Newer record wins. */
async function adoptGuest(a: Account, isNew: boolean) {
  const guest = await openDb('guest'); const recs = await guest.rec.toArray(); const photos = await guest.photos.toArray(); const kv = await guest.kv.toArray();
  const d = await openDb(a.id); if (!recs.length && !photos.length) return;
  // An existing account keeps its own profile, settings and active program; guest workouts are still added.
  await d.transaction('rw', d.rec, d.photos, d.kv, async () => {
    // One open workout: the account's own goes on, and the one from here is kept as finished.
    const open = (await d.rec.where('[type+b]').equals(['session', 'active']).toArray()).some((r) => !r.deleted && !recs.some((g) => g.id === r.id));
    if (open) for (const r of recs) if (r.type === 'session' && !r.deleted && (r.data as Session).status === 'active') { const s = r.data as Session; r.data = { ...s, status: 'done', endedAt: Math.max(s.startedAt, ...recs.filter((x) => x.type === 'set' && !x.deleted && (x.data as SetLog).sessionId === r.id).map((x) => (x.data as SetLog).at)) } satisfies Session; r.b = 'done'; }
    for (const r of recs) { if (!isNew && (r.type === 'profile' || r.type === 'prefs')) continue; if (!isNew && r.type === 'program' && r.data) r.data = { ...(r.data as object), active: false }; const o = await d.rec.get(r.id); if (!o || o.hlc < r.hlc) await d.rec.put({ ...r, dirty: 1 }); }
    await d.photos.bulkPut(photos); 
    for (const k of kv) {
      if (STAYS.has(k.k) || (open && OF_WORKOUT.has(k.k)) || (!isNew && OF_PLAN.has(k.k))) continue; const o = (await d.kv.get(k.k))?.v;
      if (k.k === 'photoDrafts') await d.kv.put({ k: k.k, v: [...new Map([...((o as { id: string }[] | null | undefined) ?? []), ...((k.v as { id: string }[] | null) ?? [])].map((x) => [x.id, x])).values()] }); // meal photos waiting for a connection exist nowhere else
      else if (o === undefined || o === null || (k.k === 'hlc' && String(k.v) > String(o))) await d.kv.put(k);
    }
  });
  const g = await openDb('guest'); await g.transaction('rw', g.rec, g.photos, g.kv, async () => { await g.rec.clear(); await g.photos.clear(); await g.kv.clear(); }); await openDb(a.id);
}
/** `adopt`: whether what was logged here without an account moves into this one. A new account always takes it; for an existing one the person is asked. */
export async function signIn(a: Account, isNew: boolean, adopt = isNew) { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a)); localStorage.removeItem(LEAVING); if (adopt) await adoptGuest(a, isNew); location.assign('/'); }
/** Signing out without a connection leaves the session alive on the server, so it is remembered and finished as soon as possible. */
export const isLeaving = () => localStorage.getItem(LEAVING) === '1';
export async function finishLeaving(): Promise<boolean> {
  if (!isLeaving()) return true;
  try { await api('/auth/logout', { method: 'POST', account: null }); } catch (e) { if (!(e instanceof ApiError && (e.status === 401 || e.status === 403))) return false; }
  localStorage.removeItem(LEAVING); return true;
}
export async function signOut(wipe: boolean) { localStorage.setItem(LEAVING, '1'); await finishLeaving(); const a = readAccount(); localStorage.removeItem(ACCOUNT_KEY); if (wipe && a) { const d = await openDb(a.id); await d.delete(); } location.assign('/'); }

export interface AppCtx {
  account: Account | null; features: Features; prefs: Prefs; profile: WithId<Profile> | null; catalog: Catalog | null;
  library: LibraryExercise[]; ex: (id: string) => LibraryExercise | undefined; aliases: Alias[];
  setPrefs: (p: Partial<Prefs>) => Promise<void>; setProfile: (p: Partial<Profile>) => Promise<void>;
}
const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => useContext(Ctx)!;

export async function loadLibrary(): Promise<LibraryExercise[]> {
  const cat = await getKv<Catalog>('catalog'); const own = await all('exercise');
  return mergeLibrary(cat ?? null, own);
}
function mergeLibrary(cat: Catalog | null, own: WithId<Exercise>[]): LibraryExercise[] {
  const m = new Map(EXERCISES.map((e) => [e.id, e]));
  for (const [id, o] of Object.entries(cat?.exercises ?? {})) { const b = m.get(id); if (b) m.set(id, { ...b, ...o, id }); else if (o.name && o.primary && o.pattern) m.set(id, { ...(o as Exercise), id }); }
  for (const e of own) m.set(e.id, e);
  return [...m.values()];
}
export const loadProfile = async () => (await get('profile', 'profile')) ?? { ...DEFAULT_PROFILE, id: 'profile' };
export const loadPrefs = async () => ({ ...DEFAULT_PREFS, ...(await get('prefs', 'prefs')) });

export function AppProvider({ children }: { children: ReactNode }) {
  const [account] = useState(readAccount); const [ready, setReady] = useState(false); const [failed, setFailed] = useState<string | null>(null); const [slow, setSlow] = useState(false);
  const [features, setFeatures] = useState<Features>({ ai: false, usda: false, push: false });
  useEffect(() => { const f = () => void finishLeaving(); addEventListener('online', f); return () => removeEventListener('online', f); }, []);
  useEffect(() => {
    void (async () => {
      try { await openDb(account?.id ?? 'guest'); } catch (e) { setFailed(String(e)); return; }
      setFeatures((await getKv<Features>('features')) ?? { ai: false, usda: false, push: false }); setReady(true); void caches?.open('meitar-meta').then((c) => c.put('/account', new Response(account?.id ?? 'guest'))).catch(() => {}); startSync(!!account);
      void navigator.storage?.persist?.();
      try { const h = await api<{ features: Features }>('/health'); setFeatures(h.features); await setKv('features', h.features); await setKv('catalog', await api<Catalog>('/catalog')); } catch { /* offline: cached copy is used */ }
    })();
  }, [account]);
  useEffect(() => onWriteFailed((full) => toast(full ? t('לא נשמר: אין מקום פנוי במכשיר.', 'Not saved: this device is out of space.') : t('השינוי לא נשמר. כדאי לנסות שוב.', 'The change wasn’t saved. Try again.'))), []);
  const data = useLiveQuery(async () => {
    if (!ready) return null;
    const [profile, prefs, own, catalog] = await Promise.all([get('profile', 'profile'), get('prefs', 'prefs'), all('exercise'), getKv<Catalog>('catalog')]);
    return { profile: profile ?? null, prefs: { ...DEFAULT_PREFS, lang: browserLang(), ...prefs } as Prefs, own, catalog: catalog ?? null };
  }, [ready]);
  // WebKit can leave its store locked when a page is reloaded in the middle of a write (tests/webkit). A blank screen would explain nothing.
  useEffect(() => { if (data) return; const id = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(id); }, [data]);
  const value = useMemo<AppCtx | null>(() => {
    if (!data) return null;
    setLocale(data.prefs.lang, data.prefs.units); setPublished(data.catalog?.principles ?? {}); document.documentElement.dataset.theme = data.prefs.theme; localStorage.setItem('meitar.theme', data.prefs.theme); document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    // `ex` also finds what was taken off the list: logged workouts still use it.
    const everything = mergeLibrary(data.catalog, data.own); const library = everything.filter((e) => !e.hidden); const m = new Map(everything.map((e) => [e.id, e]));
    return {
      account, features, prefs: data.prefs, profile: data.profile, catalog: data.catalog, library, ex: (id) => m.get(id),
      aliases: library.map((e) => ({ id: e.id, names: [e.name.he, e.name.en, ...e.aliases] })),
      setPrefs: async (p) => { const { id: _, ...cur } = { ...data.prefs, id: '' }; const d = db(); await d.transaction('rw', d.rec, d.kv, async () => { await put('prefs', 'prefs', { ...cur, ...((await get('prefs', 'prefs')) as Prefs | undefined), ...p }); }); },
      setProfile: async (p) => { if (await get('profile', 'profile')) await patch('profile', 'profile', p); else await put('profile', 'profile', { ...DEFAULT_PROFILE, ...p }); },
    };
  }, [data, account, features]);
  if (failed) return <main className="fatal"><h1>Form</h1><p>האחסון בדפדפן חסום, ולכן אי אפשר לשמור נתונים. כדאי לצאת ממצב גלישה פרטית ולנסות שוב.</p><p dir="ltr">Browser storage is blocked, so nothing can be saved. Leave private browsing and try again.</p></main>;
  if (!value) return slow ? <main className="fatal"><h1>Form</h1><p>האחסון במכשיר לא עונה כרגע. מה שכבר נשמר לא נמחק. כדאי לסגור את האפליקציה לגמרי ולפתוח אותה שוב.</p><p dir="ltr">Storage on this device isn’t answering. What was already saved is still there. Close the app completely and open it again.</p><button className="btn primary" onClick={() => location.reload()}>לנסות שוב · Try again</button></main> : null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAll = <T extends EntityType>(type: T) => useLiveQuery(() => all(type), [type]);
export const useOne = <T extends EntityType>(type: T, id: string | undefined) => useLiveQuery(async () => (id ? ((await get(type, id)) ?? null) : null), [type, id]);
export const useByA = <T extends EntityType>(type: T, a: string): WithId<Entity<T>>[] | undefined => useLiveQuery(() => byA(type, a), [type, a]);
