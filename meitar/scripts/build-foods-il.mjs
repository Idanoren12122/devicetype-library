// Builds public/data/foods-il.json and foods-il-micros.json from Israel's national nutrition database (data.gov.il, "Other (Open)").
// Usage: node scripts/build-foods-il.mjs [folder with already downloaded <resource id>.json files]
// The main file is what search needs. Vitamins and minerals live in a second file with the same row order, loaded only when shown.
import { readFileSync, writeFileSync } from 'node:fs';
const API = 'https://data.gov.il/api/3/action/';
const FOODS = 'c3cb0630-0650-46c1-a068-82d575c094b2', UNITS = '98fb46fe-e8de-4067-94d2-b0a8ea4269da', WEIGHTS = '755d28c0-75f7-40e1-9c8c-ecdd106f9b2d';
const dir = process.argv[2];
const get = async (id) => (dir ? JSON.parse(readFileSync(`${dir}/${id}.json`, 'utf8')) : await (await fetch(`${API}datastore_search?limit=32000&resource_id=${id}`)).json()).result.records;
const [foods, units, weights] = await Promise.all([get(FOODS), get(UNITS), get(WEIGHTS)]);

// Column → our key. Units (all per 100 g) were confirmed by comparing known foods with USDA values; tests/unit/foods.test.ts repeats the check.
// vitamin_a_re holds µg of retinol activity equivalents. folate is total folate in µg (folate_dfe is empty in the source).
const MICROS = {
  sugars: 'total_sugars', satFat: 'saturated_fat', transFat: 'trans_fatty_acids', cholesterol: 'cholesterol', sodium: 'sodium', potassium: 'potassium', calcium: 'calcium', iron: 'iron',
  magnesium: 'magnesium', phosphorus: 'phosphorus', zinc: 'zinc', vitA: 'vitamin_a_re', vitC: 'vitamin_c', vitD: 'vitamin_d', vitE: 'vitamin_e', vitB1: 'thiamin', vitB2: 'riboflavin',
  vitB3: 'niacin', vitB6: 'vitamin_b6', folate: 'folate', vitB12: 'vitamin_b12',
};
const n = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v) * 100) / 100);

const unit = new Map(units.map((u) => [String(u.smlmida), u.shmmida.replace(/\s+/g, ' ').trim()])); const names = [];
const index = (name) => { const i = names.indexOf(name); return i >= 0 ? i : names.push(name) - 1; };
const servings = new Map();
for (const w of weights) {
  const name = unit.get(String(w.mida)); const g = Math.round(Number(w.mishkal) * 10) / 10;
  if (!name || name === 'גרמים' || name === 'קילוגרם' || !(g > 0 && g <= 2000)) continue;
  const k = String(w.mmitzrach); if (!servings.has(k)) servings.set(k, []);
  servings.get(k).push([name, g]);
}

let skipped = 0; const dropped = []; const rows = [], micros = [];
for (const f of foods) {
  const m = [f.food_energy, f.protein, f.carbohydrates, f.total_fat].map(n); const name = String(f.shmmitzrach ?? '').replace(/\s+/g, ' ').replace(/ ,\s?/g, ', ').trim();
  // Out: infant formula and enteral products, survey averages ("FFQ"), rows without the four core values, physically impossible rows.
  if (!name || m.some((x) => x === null) || m[1] + m[2] + m[3] > 105 || m[0] > 905 || /תמ"ל|תרכובת מזון לתינוקות|^FFQ/.test(name)) { skipped++; continue; }
  const x = Object.fromEntries(Object.entries(MICROS).map(([k, c]) => [k, n(f[c])]));
  // A few source cells are clearly misplaced decimals. A part cannot exceed its whole, and these two caps sit above every real food in the table: such a value becomes unknown, not corrected.
  const bad = (k, why) => { dropped.push(`${k} ${x[k]} (${why}) ${name}`); x[k] = null; };
  if (x.sugars > m[2] + 1) bad('sugars', `carbs ${m[2]}`); if (x.satFat > m[3] + 0.5) bad('satFat', `fat ${m[3]}`); if (x.transFat > m[3] + 0.5) bad('transFat', `fat ${m[3]}`);
  if (x.zinc > 100) bad('zinc', 'over 100 mg'); if (x.vitD > 30) bad('vitD', 'over 30 µg');
  const s = (servings.get(String(f.Code)) ?? servings.get(String(f.smlmitzrach)) ?? []).slice(0, 8);
  rows.push([String(f.smlmitzrach), name, String(f.english_name ?? '').replace(/\s+/g, ' ').trim(), ...m, n(f.total_dietary_fiber), s.flatMap(([u, g]) => [index(u), g])]);
  micros.push(Object.values(x));
}
const fetched = new Date().toISOString().slice(0, 10); const out = (file, data) => writeFileSync(new URL(`../public/data/${file}`, import.meta.url), JSON.stringify(data));
out('foods-il.json', { source: 'data.gov.il/dataset/nutrition-database', fetched, units: names, rows });
out('foods-il-micros.json', { fetched, keys: Object.keys(MICROS), rows: micros });
console.log({ rows: rows.length, skipped, withServings: rows.filter((r) => r[8].length).length, droppedMicros: dropped.length }); console.log(dropped.join('\n'));
