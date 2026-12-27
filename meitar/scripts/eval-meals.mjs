// Measures photo readings against weighed meals. Method, file format and what we know so far: docs/MEAL_EVAL.md
//
//   node scripts/eval-meals.mjs <folder>            report from saved readings; sends nothing
//   node scripts/eval-meals.mjs <folder> --send     first sends every photo that has no saved reading (costs money)
//   options: --split dev|test   --run <name>   --limit <n>   --lang he|en   --json
//
// <folder>/meals.csv      dish,photo,photo2,split,hint,item,grams,kcal,protein  (one row per weighed food; photo2, split, hint may be missing)
// <folder>/confirmed.csv  dish,kcal,protein,edits  (optional: the total approved in the app and the number of lines changed)
// --send needs MEITAR_URL and MEITAR_COOKIE ("meitar=…" or "__Host-meitar=…" of a signed-in account; an admin account also gives the cost).
// Keep the folder outside the repository: these are private photos.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'); const argv = process.argv.slice(2); const FLAGS = ['--split', '--run', '--limit', '--lang'];
const opt = (k) => { const i = argv.indexOf(k); return i < 0 ? undefined : argv[i + 1]; }; const folder = argv.find((a, i) => !a.startsWith('--') && !FLAGS.includes(argv[i - 1]));
const stop = (m) => { console.error(m); process.exit(1); };
if (!folder) stop('Usage: node scripts/eval-meals.mjs <folder> [--send] [--split dev|test] [--run name] [--limit n] [--lang he|en] [--json]');
const dir = resolve(folder), split = opt('--split'), run = opt('--run') ?? 'default', lang = opt('--lang') ?? 'he', limit = Number(opt('--limit') ?? Infinity);
if (split && split !== 'dev' && split !== 'test') stop('--split is dev or test'); if (!/^[\w.-]+$/.test(run)) stop('--run may contain letters, digits, dot, dash'); if (lang !== 'he' && lang !== 'en') stop('--lang is he or en'); if (Number.isNaN(limit)) stop('--limit is a number');
if (!existsSync(`${dir}/meals.csv`)) stop(`Missing ${dir}/meals.csv`);

const load = async (f) => (await runnerImport(`${root}/${f}`, { root, configFile: false, logLevel: 'error' })).module;
const [E, S, F, M] = await Promise.all(['src/shared/food/evaluate.ts', 'src/shared/food/scan.ts', 'src/app/lib/foods.ts', 'src/shared/meal-scan.ts'].map(load));
let list; try { list = E.dishes(E.parseCsv(readFileSync(`${dir}/meals.csv`, 'utf8'))); } catch (e) { stop(`meals.csv, ${e.message}`); }
const wanted = list.filter((d) => !split || d.split === split); const file = `${dir}/readings-${run}.json`; const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { lang, readings: {} };
if (saved.lang !== lang) stop(`${file} was made with --lang ${saved.lang}`);

if (argv.includes('--send')) {
  const base = process.env.MEITAR_URL?.replace(/\/$/, ''), cookie = process.env.MEITAR_COOKIE; if (!base || !cookie) stop('--send needs MEITAR_URL and MEITAR_COOKIE');
  if (new URL(base).protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(new URL(base).hostname)) stop('Use https: the photos and the session would travel in the clear.');
  const headers = { cookie, origin: new URL(base).origin, 'X-Meitar': '1', 'content-type': 'application/json' }; const spend = async () => { const r = await fetch(`${base}/api/admin/overview`, { headers }).catch(() => null); return r?.ok ? ((await r.json()).aiSpend?.usd ?? null) : null; };
  const todo = wanted.filter((d) => !saved.readings[d.dish]).slice(0, limit); console.error(`Sending ${todo.reduce((s, d) => s + d.photos.length, 0)} photos of ${todo.length} dishes to ${base}, which passes them to the AI provider.`);
  const { chromium } = await import('@playwright/test'); const browser = await chromium.launch(); const page = await browser.newPage(); const before = await spend(); let sent = 0;
  try {
    for (const d of todo) {
      const images = []; for (const p of d.photos) { const path = resolve(dir, p); if (!path.startsWith(`${dir}/`) || !existsSync(path)) stop(`Photo not found in the folder: ${p}`); images.push({ media_type: 'image/jpeg', data: await shrink(page, readFileSync(path).toString('base64'), p) }); }
      const at = performance.now(); const r = await fetch(`${base}/api/ai/meal-scan`, { method: 'POST', headers, body: JSON.stringify({ images, ...(d.hint && { hint: d.hint }), lang }), signal: AbortSignal.timeout(90_000) }).catch((e) => ({ ok: false, status: 0, json: async () => ({ error: { code: e.name === 'TimeoutError' ? 'timeout' : 'network' } }) }));
      const ms = Math.round(performance.now() - at); const body = await r.json().catch(() => ({})); const code = body.error?.code ?? `http_${r.status}`;
      if (!r.ok && ([401, 403].includes(r.status) || ['ai_scan_limit', 'ai_budget', 'ai_unavailable', 'network'].includes(code))) { console.error(`Stopped at "${d.dish}": ${code}. Finished readings are saved; run the same command again later.`); break; }
      if (code === 'rate_limited') { console.error('Rate limit, waiting a minute.'); await new Promise((ok) => setTimeout(ok, 60_000)); todo.push(d); continue; }
      const good = r.ok ? M.MealScanResult.safeParse(body) : null; saved.readings[d.dish] = { ms, photos: d.photos.length, ...(good?.success ? { result: good.data } : { failure: r.ok ? 'bad_answer' : code }) }; sent++; writeFileSync(file, JSON.stringify(saved, null, 1)); console.error(`${sent}/${todo.length} ${d.dish} ${(ms / 1000).toFixed(1)} s`);
    }
  } finally { await browser.close(); }
  const after = await spend(); if (sent && before !== null && after !== null && after >= before) { saved.cost = { usd: (saved.cost?.usd ?? 0) + after - before, dishes: (saved.cost?.dishes ?? 0) + sent }; writeFileSync(file, JSON.stringify(saved, null, 1)); }
}

/** Close to the preparation in the app: upright, at most 1400 px and about 400 KB, JPEG, no metadata. */
async function shrink(page, b64, name) {
  const out = await page.evaluate(async (b64) => { const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const img = await createImageBitmap(new Blob([bytes])).catch(() => null); if (!img) return null; const k = Math.min(1, 1400 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); let url = ''; for (const q of [0.82, 0.7, 0.55, 0.4]) { url = c.toDataURL('image/jpeg', q); if (url.length * 0.75 <= 400_000) break; } return url.split(',')[1]; }, b64);
  return out ?? stop(`${name} cannot be opened here (HEIC?). Export it as JPEG.`);
}

const table = F.buildTable(JSON.parse(readFileSync(`${root}/public/data/foods-il.json`, 'utf8')), lang); const confirmed = new Map((existsSync(`${dir}/confirmed.csv`) ? E.parseCsv(readFileSync(`${dir}/confirmed.csv`, 'utf8')) : []).map((r) => [r.dish, r]));
for (const [d, r] of confirmed) if (!list.some((x) => x.dish === d) || ['kcal', 'protein', 'edits'].some((k) => r[k] === '' || !(Number(r[k]) >= 0))) stop(`confirmed.csv: check the row of "${d}"`);
const readings = wanted.filter((d) => saved.readings[d.dish] || confirmed.has(d.dish)).map((d) => {
  const s = saved.readings[d.dish], c = confirmed.get(d.dish); let before = null, failure = s?.failure ?? (s ? null : 'not_sent');
  if (s?.result && s.result.status !== 'needs_review') failure = s.result.status;
  else if (s?.result) { const draft = S.draftFromScan(s.result, table.index, lang, s.photos), t = S.totals(draft), names = new Map(s.result.items.map((i) => [i.id, [i.name_he, i.name_en]])); before = { kcal: t.macros.kcal, protein: t.macros.protein, low: t.low, high: t.high, open: S.unresolved(draft).length, items: S.active(draft).map((i) => ({ names: [...(names.get(i.id) ?? []), i.food?.name ?? i.name], grams: i.unit === 'g' ? i.amount : null })) }; }
  return { dish: d.dish, split: d.split, truth: d.items, before, failure, after: c ? { kcal: Number(c.kcal), protein: Number(c.protein), edits: Number(c.edits) } : null, ms: s?.ms ?? null };
});
const models = [...new Set(Object.values(saved.readings).flatMap((r) => (r.result ? [r.result.model] : [])))]; const cost = saved.cost?.dishes ? saved.cost.usd / saved.cost.dishes : null;
const parts = split ? [split] : ['dev', 'test']; const out = { run, models, lang, weighedDishes: wanted.length, withoutReading: wanted.length - readings.length, costPerDishUsd: cost, ...Object.fromEntries(parts.map((s) => [s, E.report(readings, s)])) };
if (argv.includes('--json')) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
const f = (n, d = 0) => (n === null ? '–' : n.toFixed(d)), pct = (n) => (n === null ? '–' : `${Math.round(n * 100)}%`), sign = (n, d = 0) => (n === null ? '–' : `${n > 0 ? '+' : ''}${n.toFixed(d)}`); const line = (k, v) => console.log(`  ${k.padEnd(26)}${v}`);
console.log(`Run "${run}", model ${models.join(', ') || 'none yet'}. ${wanted.length} weighed dishes, ${out.withoutReading} without a reading.`);
for (const s of parts) {
  const r = out[s]; console.log(`\n${s === 'dev' ? 'DEV (used while tuning)' : 'TEST (held back; the number to quote)'}  n = ${r.n}${r.n && r.n < 30 ? '  small sample, not a basis for a claim' : ''}`); if (!r.n) continue;
  line('read / failed / incomplete', `${r.read} / ${r.n - r.read}${r.n - r.read ? ` (${Object.entries(r.failed).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''} / ${r.open}`);
  for (const [k, e, u, d] of [['kcal before confirming', r.before.kcal, 'kcal', 0], ['kcal after confirming', r.after.kcal, 'kcal', 0], ['protein before', r.before.protein, 'g', 1], ['protein after', r.after.protein, 'g', 1], ['same dishes, before', r.paired.before, 'kcal', 0], ['same dishes, after', r.paired.after, 'kcal', 0], ['portion of matched foods', r.items.grams, 'g', 0]]) line(k, `n ${e.n}  MAE ${f(e.mae, d)} ${u}  median ${f(e.median, d)}  bias ${sign(e.bias, d)}  relative ${pct(e.relative)}`);
  line('weighed kcal inside range', `${pct(r.inRange.share)} of ${r.inRange.n}`); line('foods', `${r.items.weighed} weighed, ${r.items.matched} matched by name, ${r.items.missed} missed, ${r.items.extra} extra`); line('dishes corrected', `${pct(r.corrected.share)} of ${r.corrected.n}, ${f(r.corrected.edits, 1)} edits each`); line('time', `median ${f(r.latency.median === null ? null : r.latency.median / 1000, 1)} s, p95 ${f(r.latency.p95 === null ? null : r.latency.p95 / 1000, 1)} s`);
}
console.log(`\nCost per dish: ${cost === null ? 'unknown (needs an admin account while sending)' : `$${cost.toFixed(4)}, from the server's own spending estimate; includes other use of the server at the same time`}`);
