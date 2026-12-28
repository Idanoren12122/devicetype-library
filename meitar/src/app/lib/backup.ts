/**
 * Export, backup and restore. Everything runs on the device; nothing here talks to a server.
 * A restore validates every record against SCHEMAS and keeps the original ids, so importing twice never duplicates.
 */
import { z } from 'zod';
import { PRIVATE, hostSave } from './host';
import { type EntityType, type Machine, type Macros, MICRO_UNITS, MICROS, type Program, SCHEMAS, SINGLETONS, type Session, type SetLog, type WithId } from '../../shared/model';
import { DAY, toDate } from '../../shared/engine/util';
import { localName } from '../../shared/engine/planner';
import { loadLibrary } from './app';
import { type Photo, type Rec, type Write, all, db, write } from './db';
import { getLang, t, tl } from './i18n';

const MAX_BYTES = 400 * 1024 * 1024;
const IMAGE = /^image\/(jpeg|png|webp|heic|heif|avif)$/;
const RawRecord = z.object({ id: z.string().min(1).max(80), type: z.string(), data: z.unknown() });
const RawPhoto = z.object({ id: z.string().min(1).max(80), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), pose: z.enum(['front', 'side', 'back']), type: z.string().regex(IMAGE), data: z.string() });
interface Valid { id: string; type: EntityType; data: Record<string, unknown> }
interface Parsed { exportedAt: number; title: string | null; /** A private file that only the server's admin account may take in. */ adminOnly: boolean; records: Valid[]; photos: z.infer<typeof RawPhoto>[]; invalid: number }

/* ------------------------------------------------------------------ bytes */
const toBase64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const fromBase64 = (s: string, type: string): Blob | null => { try { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Blob([u], { type }); } catch { return null; } };
/** Key order never decides whether two records are the same. */
const canon = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/* ----------------------------------------------------------------- export */
export async function exportBackup(): Promise<Blob> {
  const rows = (await db().rec.toArray()).filter((r) => !r.deleted); const photos = await db().photos.toArray(); const pics = [];
  for (const p of photos) pics.push({ id: p.id, date: p.date, pose: p.pose, type: p.blob.type || 'image/jpeg', data: await toBase64(p.blob) });
  return new Blob([JSON.stringify({ app: 'meitar', v: 1, exportedAt: Date.now(), records: rows.map((r) => ({ id: r.id, type: r.type, data: r.data })), photos: pics })], { type: 'application/json' });
}

/* ---------------------------------------------------------------- reading */
/** Throws an Error with a message that can be shown as is. */
async function read(file: Blob): Promise<Parsed> {
  if (file.size > MAX_BYTES) throw new Error(t('הקובץ גדול מדי.', 'The file is too large.'));
  let j: Record<string, unknown>;
  try { j = JSON.parse((await file.text()).replace(/^\uFEFF/, '')) as Record<string, unknown>; } catch { throw new Error(t('זה לא קובץ גיבוי תקין. הוא אולי נקטע בהורדה.', 'This isn’t a valid backup file. The download may have been cut short.')); }
  // "What the server holds about you" is the same data in the server's own wrapping.
  if (j && typeof j === 'object' && j.format === 'meitar-export' && Array.isArray(j.records)) j = { ...j, app: 'meitar', records: (j.records as ({ deleted?: unknown } | null)[]).filter((r) => !r?.deleted) };
  if (!j || typeof j !== 'object' || j.app !== 'meitar' || !Array.isArray(j.records)) throw new Error(t('הקובץ לא נוצר ב־Form.', 'This file was not made by Form.'));
  if (j.v !== 1) throw new Error(t('הגיבוי נוצר בגרסה חדשה יותר. צריך לעדכן את האפליקציה ולנסות שוב.', 'This backup comes from a newer version. Update the app and try again.'));
  const seen = new Set<string>(); const records: Valid[] = []; let invalid = 0;
  for (const raw of j.records) {
    const r = RawRecord.safeParse(raw); if (!r.success || !Object.hasOwn(SCHEMAS, r.data.type) || seen.has(r.data.id)) { invalid++; continue; }
    const type = r.data.type as EntityType; const p = SCHEMAS[type].safeParse(r.data.data);
    // Fixed-id records keep their fixed id, and nothing else may take it.
    if (!p.success || SINGLETONS.includes(type) !== (SINGLETONS as readonly string[]).includes(r.data.id) || (SINGLETONS.includes(type) && r.data.id !== type)) { invalid++; continue; }
    seen.add(r.data.id); records.push({ id: r.data.id, type, data: p.data as Record<string, unknown> });
  }
  const photos: Parsed['photos'] = []; for (const raw of Array.isArray(j.photos) ? j.photos : []) { const p = RawPhoto.safeParse(raw); if (p.success) photos.push(p.data); else invalid++; }
  // A file without a date can never win over something already on the device.
  const at = typeof j.exportedAt === 'number' && Number.isFinite(j.exportedAt) ? Math.min(j.exportedAt, Date.now()) : 0;
  return { exportedAt: at, title: typeof j.title === 'string' && j.title.trim() ? j.title.trim().slice(0, 120) : null, adminOnly: j.for === 'admin', records, photos, invalid };
}

const repsText = (s: SetLog) => `${s.reps}${s.repsMax ? `–${s.repsMax}` : ''}${s.partials ? ` +${s.partials}` : ''}`;
/** `load` and `certainty` are the raw enum values ('perSide', 'estimated'…), so the caller words them. */
export async function previewBackup(file: Blob): Promise<{ counts: Record<string, number>; invalid: number; hasProfile: boolean; photos: number; alreadyHere: number; title: string | null; adminOnly: boolean; programs: { id: string; name: string }[]; sessions: { id: string; name: string; date: string; sets: { exercise: string; weight: number | null; load: string; reps: string; certainty: string; note: string }[] }[] }> {
  const f = await read(file); const counts: Record<string, number> = {}; for (const r of f.records) counts[r.type] = (counts[r.type] ?? 0) + 1;
  const local = await db().rec.bulkGet(f.records.map((r) => r.id)); const pics = await db().photos.bulkGet(f.photos.map((p) => p.id));
  const ses = f.records.filter((r) => r.type === 'session'); let sessions: Awaited<ReturnType<typeof previewBackup>>['sessions'] = [];
  if (ses.length > 0 && ses.length <= 3) {
    const names = new Map((await loadLibrary()).map((e) => [e.id, tl(e.name)])); for (const r of f.records) if (r.type === 'exercise') names.set(r.id, tl(r.data.name as { he: string; en: string }));
    const sets = f.records.filter((r) => r.type === 'set').map((r) => r.data as unknown as SetLog);
    sessions = ses.map((s) => ({ id: s.id, name: localName(String(s.data.name), getLang()), date: String(s.data.date), sets: sets.filter((x) => x.sessionId === s.id).sort((a, b) => a.order - b.order).map((x) => ({ exercise: names.get(x.exerciseId) ?? x.exerciseId, weight: x.weight, load: x.load, reps: repsText(x), certainty: x.certainty, note: x.note })) }));
  }
  return { counts, invalid: f.invalid, hasProfile: f.records.some((r) => r.type === 'profile'), photos: f.photos.length, alreadyHere: local.filter((r) => r && !r.deleted).length + pics.filter(Boolean).length, title: f.title, adminOnly: f.adminOnly, programs: f.records.filter((r) => r.type === 'program').map((r) => ({ id: r.id, name: String(r.data.name) })), sessions };
}

/* ---------------------------------------------------------------- restore */
/**
 * What is already here and was edited after the backup was made stays. What was deleted here comes back, because that is
 * what a restore is for. `profile: true` is an explicit choice, so it replaces the profile and settings of a fresh install.
 */
export async function importBackup(file: Blob, opts: { profile: boolean; admin?: boolean }): Promise<{ added: number; updated: number; skipped: number; invalid: number }> {
  const f = await read(file); if (f.adminOnly && !opts.admin) throw new Error(t('הקובץ הזה מיועד לחשבון המנהל בלבד.', 'This file is for the admin account only.')); const out = { added: 0, updated: 0, skipped: 0, invalid: f.invalid }; const writes: Write[] = [];
  const local = await db().rec.bulkGet(f.records.map((r) => r.id));
  const keep = (o: Rec | undefined, r: Valid) => !!o && !o.deleted && !(opts.profile && SINGLETONS.includes(r.type)) && Number(o.hlc.slice(0, 13)) > f.exportedAt;
  f.records.forEach((r, i) => {
    const o = local[i];
    if (o && o.type !== r.type) { out.invalid++; return; }
    if ((!opts.profile && SINGLETONS.includes(r.type)) || keep(o, r) || (o && !o.deleted && canon(o.data) === canon(r.data))) { out.skipped++; return; }
    if (o && !o.deleted) out.updated++; else out.added++;
    writes.push({ type: r.type, id: r.id, data: r.data } as unknown as Write);
  });

  // One active program and one open workout. What is running on this device wins over the file.
  const touched = new Set(writes.map((w) => w.id));
  const here = (await all('program')).filter((p) => p.active && !touched.has(p.id));
  const coming = writes.filter((w) => w.type === 'program' && w.data?.active).sort((a, b) => (b.data as Program).createdAt - (a.data as Program).createdAt);
  coming.forEach((w, i) => { if (here.length || i) w.data = { ...(w.data as Program), active: false }; });
  const open = (await all('session')).some((s) => s.status === 'active' && !touched.has(s.id)); const setAt = new Map<string, number>();
  for (const r of f.records) if (r.type === 'set') { const s = r.data as unknown as SetLog; setAt.set(s.sessionId, Math.max(setAt.get(s.sessionId) ?? 0, s.at)); }
  writes.filter((w) => w.type === 'session' && w.data?.status === 'active').sort((a, b) => (b.data as Session).startedAt - (a.data as Session).startedAt)
    .forEach((w, i) => { if (open || i) { const s = w.data as Session; w.data = { ...s, status: 'done', endedAt: Math.max(s.startedAt, setAt.get(w.id) ?? 0) }; } });
  await write(writes); // one transaction: all of it or none of it

  const old = await db().photos.bulkGet(f.photos.map((p) => p.id)); const pics: Photo[] = [];
  f.photos.forEach((p, i) => { if (old[i]) { out.skipped++; return; } const blob = fromBase64(p.data, p.type); if (!blob?.size) { out.invalid++; return; } pics.push({ id: p.id, date: p.date, pose: p.pose, blob }); out.added++; });
  if (pics.length) await db().photos.bulkPut(pics);
  return out;
}

/* -------------------------------------------------------------------- csv */
type Cell = string | number | boolean | null | undefined;
/** RFC 4180. Text a spreadsheet would run as a formula gets a leading apostrophe; numbers are left alone. */
const cell = (v: Cell): string => {
  if (v === null || v === undefined) return ''; if (typeof v !== 'string') return String(v);
  const s = /^\s*[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replaceAll('"', '""')}"` : s;
};
const sheet = (name: string, head: string[], rows: Cell[][]) => ({ name: `form-${name}-${toDate(Date.now())}.csv`, blob: new Blob([`\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' }) });
const stamp = (ms: number | null) => { if (ms === null) return ''; const d = new Date(ms); return `${toDate(ms)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const byDate = <T extends { date: string }>(l: T[]) => [...l].sort((a, b) => a.date.localeCompare(b.date));

export async function exportCsv(): Promise<{ name: string; blob: Blob }[]> {
  const [sets, ses, machines, body, meals, sleep, rec, lib] = await Promise.all([all('set'), all('session'), all('machine'), all('body'), all('meal'), all('sleep'), all('recovery'), loadLibrary()]);
  const S = new Map(ses.map((s) => [s.id, s])), M = new Map<string, WithId<Machine>>(machines.map((m) => [m.id, m])), E = new Map(lib.map((e) => [e.id, e]));
  const key = (s: SetLog) => S.get(s.sessionId)?.startedAt ?? s.at; sets.sort((a, b) => key(a) - key(b) || a.order - b.order);
  const girths = ['chest', 'waist', 'hips', 'arm', 'thigh', 'calf', 'shoulders', 'neck'] as const; const macros = ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const;
  return [
    sheet('sets', ['date', 'workout', 'exercise_he', 'exercise_en', 'machine', 'type', 'set_order', 'weight_kg', 'load', 'side', 'reps', 'reps_max', 'partial_reps', 'rir', 'failure', 'technique', 'range_of_motion', 'pain_0_10', 'pain_note', 'rest_target_sec', 'rest_sec', 'rest_measured', 'certainty', 'note', 'logged_at'],
      sets.map((s) => { const w = S.get(s.sessionId), e = E.get(s.exerciseId); return [w?.date ?? toDate(s.at), w && localName(w.name, getLang()), e?.name.he ?? s.exerciseId, e?.name.en ?? s.exerciseId, s.machineId ? M.get(s.machineId)?.name : '', s.kind, s.order, s.weight, s.load, s.side, s.reps, s.repsMax, s.partials, s.rir, s.failure, s.technique, s.rom, s.pain, s.painNote, s.restTargetSec, s.restSec, s.restSec === null ? null : s.restMeasured, s.certainty, s.note, stamp(s.at)]; })),
    sheet('body', ['date', 'weight_kg', 'fat_pct', 'fat_method', ...girths.map((g) => `${g}_cm`)], byDate(body).map((b) => [b.date, b.weightKg, b.fatPct, b.fatMethod, ...girths.map((g) => b.girths[g])])),
    // One row per food. An empty nutrient cell means unknown, not zero.
    sheet('meals', ['date', 'time', 'meal', 'food', 'amount', 'unit', 'amount_source', 'eaten_fraction', 'preparation', ...macros.map((m) => (m === 'kcal' ? m : `${m}_g`)), ...MICROS.map((m) => `${m}_${MICRO_UNITS[m].replace('µ', 'u')}`), 'estimated', 'source', 'source_id', 'source_version', 'meal_note'],
      [...meals].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at).flatMap((m) => m.items.map((i): Cell[] => [m.date, stamp(m.at).slice(11), m.slot, i.name, i.grams, i.unit, i.amountSource, i.fraction, i.preparation, ...macros.map((k) => (i.macros as Macros)[k]), ...MICROS.map((k) => i.macros.micros?.[k]), i.estimated, i.source, i.sourceId, i.sourceVersion, m.note]))),
    sheet('sleep', ['date', 'start', 'end', 'minutes', 'minutes_are', 'in_bed_minutes', 'quality_1_5', 'time_zone'], byDate(sleep).map((s) => [s.date, stamp(s.bedAt), stamp(s.wakeAt), s.minutes, s.asleepKnown ? 'asleep' : 'in_bed', s.inBedMinutes, s.quality, s.tz])),
    sheet('recovery', ['date', 'fatigue_1_5', 'soreness_1_5', 'stress_1_5', 'readiness_1_5', 'motivation_1_5', 'sore_muscles', 'note'], byDate(rec).map((r) => [r.date, r.fatigue, r.soreness, r.stress, r.readiness, r.motivation, r.soreMuscles.join(' '), r.note])),
  ];
}

/* ------------------------------------------------------------------- save */
const iosApp = () => { const n = navigator as Navigator & { standalone?: boolean }; return n.standalone === true || (matchMedia('(display-mode: standalone)').matches && /iPhone|iPad|iPod/.test(n.userAgent)); };
/** An installed iPhone app has no download manager, so the share sheet ("Save to Files") is the reliable way out. */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  if (PRIVATE && await hostSave(blob, name)) return;
  if (iosApp() && navigator.canShare) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as DOMException).name === 'AbortError') return; /* closed by the user */ } }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), DAY / 1440);
}
