/** Arithmetic of the meal photo evaluation (scripts/eval-meals.mjs, docs/MEAL_EVAL.md). Pure; no network, no files. */
import { words } from './text';

export interface TruthItem { name: string; grams: number; kcal: number; protein: number }
export interface Dish { dish: string; photos: string[]; split: 'dev' | 'test'; hint: string; items: TruthItem[] }
export interface Predicted { kcal: number; protein: number; low: number; high: number; /** Lines without an amount or food values: the total is not usable without the person. */ open: number; items: { names: string[]; grams: number | null }[] }
/** What stood in the review when the person approved it, and how many lines they changed. */
export interface Confirmed { kcal: number; protein: number; edits: number }
export interface Reading { dish: string; split: 'dev' | 'test'; truth: TruthItem[]; before: Predicted | null; /** Why there is no reading. */ failure: string | null; after: Confirmed | null; ms: number | null }

/** Quoted CSV with a header row. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]]; let cell = '', quoted = false; const s = text.replace(/^\ufeff/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; } else if (c === ',') { rows.at(-1)!.push(cell); cell = ''; } else if (c === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); } else if (c !== '\r') cell += c;
  }
  rows.at(-1)!.push(cell); const [head, ...body] = rows.filter((r) => r.some((c) => c.trim())); const keys = (head ?? []).map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}
/** About a third of the dishes is held back. Depends only on the dish name, so adding photos later moves nothing. */
export function splitOf(dish: string): 'dev' | 'test' { let h = 2166136261; for (const c of dish) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return (h >>> 0) % 3 === 0 ? 'test' : 'dev'; }

const need = (r: Record<string, string>, k: string, line: number) => { const n = Number(r[k]); if (!r[k] || !Number.isFinite(n) || n < 0) throw new Error(`line ${line}: "${k}" must be a number of 0 or more`); return n; };
/** One row per weighed food: dish, photo, [photo2], [split], [hint], item, grams, kcal, protein (for that amount, not per 100 g). */
export function dishes(rows: Record<string, string>[]): Dish[] {
  const out = new Map<string, Dish>(); const seen = new Map<string, string>();
  rows.forEach((r, i) => {
    const line = i + 2; const id = r.dish; if (!id || !r.photo || !r.item) throw new Error(`line ${line}: dish, photo and item are required`); if (r.split && r.split !== 'dev' && r.split !== 'test') throw new Error(`line ${line}: split must be dev or test`);
    const photos = [r.photo, r.photo2].filter((x): x is string => !!x); const split = (r.split || splitOf(id)) as Dish['split']; const d = out.get(id) ?? { dish: id, photos, split, hint: r.hint ?? '', items: [] };
    if (d.photos.join() !== photos.join() || d.split !== split) throw new Error(`line ${line}: dish "${id}" has different photos or splits`); for (const f of photos) { if (seen.has(f) && seen.get(f) !== id) throw new Error(`line ${line}: photo "${f}" belongs to two dishes`); seen.set(f, id); }
    d.items.push({ name: r.item, grams: need(r, 'grams', line), kcal: need(r, 'kcal', line), protein: need(r, 'protein', line) }); out.set(id, d);
  });
  return [...out.values()];
}

/** Pairs a weighed food with a recognised one when every word of the shorter name is in the other. Each side is used once. */
export function pair(truth: TruthItem[], found: Predicted['items']) {
  const left = found.map((f) => ({ f, sets: f.names.map((n) => new Set(words(n).map((w) => w.s))) })); const pairs: { truth: TruthItem; grams: number | null }[] = []; let missed = 0;
  for (const x of truth) {
    const own = new Set(words(x.name).map((w) => w.s)); let best = -1, top = 0;
    left.forEach((c, i) => c.sets.forEach((s) => { const both = [...own].filter((w) => s.has(w)).length; const fit = both && both === Math.min(own.size, s.size) ? both / Math.max(own.size, s.size) : 0; if (fit > top) { top = fit; best = i; } }));
    if (best < 0) missed++; else pairs.push({ truth: x, grams: left.splice(best, 1)[0]!.f.grams });
  }
  return { pairs, missed, extra: left.length };
}

const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
export function median(a: number[]) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; }
/** Nearest-rank percentile. */
export const percentile = (a: number[], p: number) => (a.length ? [...a].sort((x, y) => x - y)[Math.max(0, Math.ceil((p / 100) * a.length) - 1)]! : null);
export interface ErrorOf { n: number; mae: number | null; median: number | null; /** Mean of estimate − weighed: above 0 = too high. */ bias: number | null; /** Total absolute error ÷ total weighed value. */ relative: number | null }
function errorOf(list: { got: number; real: number }[]): ErrorOf { const d = list.map((x) => x.got - x.real), abs = d.map(Math.abs), real = list.reduce((s, x) => s + x.real, 0); return { n: d.length, mae: mean(abs), median: median(abs), bias: mean(d), relative: real > 0 ? abs.reduce((s, x) => s + x, 0) / real : null }; }

export interface Report {
  n: number; read: number; failed: Record<string, number>; /** Readings the person had to complete before any total existed. Left out of `before`. */ open: number;
  before: { kcal: ErrorOf; protein: ErrorOf }; after: { kcal: ErrorOf; protein: ErrorOf }; /** The same dishes on both sides, the only fair before/after comparison. */ paired: { before: ErrorOf; after: ErrorOf };
  inRange: { n: number; share: number | null }; items: { weighed: number; matched: number; missed: number; extra: number; grams: ErrorOf }; corrected: { n: number; share: number | null; edits: number | null }; latency: { n: number; median: number | null; p95: number | null };
}
export function report(all: Reading[], split?: 'dev' | 'test'): Report {
  const list = split ? all.filter((r) => r.split === split) : all; const real = (r: Reading, k: 'kcal' | 'protein') => r.truth.reduce((s, i) => s + i[k], 0); const read = list.filter((r) => r.before), usable = read.filter((r) => !r.before!.open), done = list.filter((r) => r.after), both = usable.filter((r) => r.after);
  const err = (a: Reading[], side: 'before' | 'after', k: 'kcal' | 'protein') => errorOf(a.map((r) => ({ got: r[side]![k], real: real(r, k) }))); const failed: Record<string, number> = {}; for (const r of list) if (!r.before) failed[r.failure ?? 'not_read'] = (failed[r.failure ?? 'not_read'] ?? 0) + 1;
  const p = read.map((r) => pair(r.truth, r.before!.items)); const count = (f: (x: ReturnType<typeof pair>) => number) => p.reduce((s, x) => s + f(x), 0); const ms = list.flatMap((r) => (r.before && r.ms !== null ? [r.ms] : []));
  return {
    n: list.length, read: read.length, failed, open: read.length - usable.length, before: { kcal: err(usable, 'before', 'kcal'), protein: err(usable, 'before', 'protein') }, after: { kcal: err(done, 'after', 'kcal'), protein: err(done, 'after', 'protein') },
    paired: { before: err(both, 'before', 'kcal'), after: err(both, 'after', 'kcal') }, inRange: { n: usable.length, share: mean(usable.map((r) => (real(r, 'kcal') >= r.before!.low && real(r, 'kcal') <= r.before!.high ? 1 : 0))) },
    items: { weighed: read.reduce((s, r) => s + r.truth.length, 0), matched: count((x) => x.pairs.length), missed: count((x) => x.missed), extra: count((x) => x.extra), grams: errorOf(p.flatMap((x) => x.pairs.flatMap((y) => (y.grams === null ? [] : [{ got: y.grams, real: y.truth.grams }])))) },
    corrected: { n: done.length, share: mean(done.map((r) => (r.after!.edits > 0 ? 1 : 0))), edits: mean(done.map((r) => r.after!.edits)) }, latency: { n: ms.length, median: median(ms), p95: percentile(ms, 95) },
  };
}
