// Builds public/data/foods-il.json from Israel's national nutrition database (data.gov.il, "Other (Open)").
// Usage: node scripts/build-foods-il.mjs   (downloads ~3 tables, no key needed)
import { writeFileSync } from 'node:fs';
const API = 'https://data.gov.il/api/3/action/datastore_search?limit=32000&resource_id=';
const get = async (id) => (await (await fetch(API + id)).json()).result.records;
const [foods, units, weights] = await Promise.all([
  get('c3cb0630-0650-46c1-a068-82d575c094b2'), get('98fb46fe-e8de-4067-94d2-b0a8ea4269da'), get('755d28c0-75f7-40e1-9c8c-ecdd106f9b2d'),
]);
const unit = new Map(units.map((u) => [String(u.smlmida), u.shmmida.replace(/\s+/g, ' ').trim()]));
const servings = new Map();
for (const w of weights) {
  const name = unit.get(String(w.mida)); const g = Number(w.mishkal);
  if (!name || name === 'גרמים' || name === 'קילוגרם' || !(g > 0 && g <= 2000)) continue;
  const k = String(w.mmitzrach); if (!servings.has(k)) servings.set(k, []);
  servings.get(k).push([name, g]);
}
const n = (v) => (v === null || v === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 10) / 10);
let skipped = 0;
const rows = foods.flatMap((f) => {
  const m = [f.food_energy, f.protein, f.carbohydrates, f.total_fat].map(n);
  const name = String(f.shmmitzrach ?? '').replace(/\s+/g, ' ').trim();
  // Drop baby formula / enteral products and rows without the four core values or physically impossible ones.
  if (!name || m.some((x) => x === null || x < 0) || m[1] + m[2] + m[3] > 105 || m[0] > 905 || /תמ"ל|תרכובת מזון לתינוקות/.test(name)) { skipped++; return []; }
  const s = (servings.get(String(f.Code)) ?? servings.get(String(f.smlmitzrach)) ?? []).slice(0, 8);
  return [[String(f.smlmitzrach), name, String(f.english_name ?? '').trim(), ...m, n(f.total_dietary_fiber), s]];
});
writeFileSync(new URL('../public/data/foods-il.json', import.meta.url), JSON.stringify({ source: 'data.gov.il/dataset/nutrition-database', fetched: new Date().toISOString().slice(0, 10), rows }));
console.log({ rows: rows.length, skipped, withServings: rows.filter((r) => r[8].length).length });
