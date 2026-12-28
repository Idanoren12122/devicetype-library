// Re-fetches every source from PubMed (batched) or Crossref and compares title, year and DOI.
// Usage: node scripts/verify-sources.mjs   (Node ≥ 22.18, which strips TypeScript types on import)
import { SOURCES } from '../src/shared/content/sources.ts';

const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=';
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"' };
const norm = (s) => s.replace(/<[^>]+>/g, '').replace(/&(lt|gt|amp|quot);/g, (_, e) => ENTITIES[e])
  .normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === 2) throw e;
      await sleep(1000 * (i + 1));
    }
  }
}

const problems = [];
const compare = (s, rec) => {
  if (norm(rec.title) !== norm(s.title)) problems.push(`${s.id}: title differs\n    ours:   ${s.title}\n    record: ${rec.title}`);
  if (rec.year !== s.year) problems.push(`${s.id}: year ${s.year}, record says ${rec.year}`);
  if ((rec.doi ?? '').toLowerCase() !== (s.doi ?? '').toLowerCase()) problems.push(`${s.id}: doi ${s.doi}, record says ${rec.doi}`);
  if (rec.retracted) problems.push(`${s.id}: RETRACTED`);
};

const viaPubmed = SOURCES.filter((s) => s.pmid), viaCrossref = SOURCES.filter((s) => !s.pmid);
for (let i = 0; i < viaPubmed.length; i += 100) {
  if (i) await sleep(400); // ≤ 3 requests/s
  const batch = viaPubmed.slice(i, i + 100);
  const { result } = await getJson(EUTILS + batch.map((s) => s.pmid).join(','));
  for (const s of batch) {
    const r = result?.[s.pmid];
    if (!r || r.error) { problems.push(`${s.id}: pmid ${s.pmid} not found`); continue; }
    compare(s, { title: r.title, year: Number(r.pubdate.slice(0, 4)), doi: r.articleids.find((a) => a.idtype === 'doi')?.value, retracted: r.pubtype.includes('Retracted Publication') });
  }
}
for (const s of viaCrossref) {
  if (!s.doi) { problems.push(`${s.id}: no pmid or doi`); continue; }
  try {
    const m = (await getJson(`https://api.crossref.org/works/${encodeURIComponent(s.doi)}`)).message;
    compare(s, { title: m.title[0], year: m.issued['date-parts'][0][0], doi: m.DOI, retracted: (m['updated-by'] ?? []).some((u) => u.type === 'retraction') });
  } catch (e) { problems.push(`${s.id}: Crossref lookup failed (${e.message})`); }
}

for (const p of problems) console.error(`✗ ${p}`);
console.log(`${SOURCES.length} sources checked (${viaPubmed.length} PubMed, ${viaCrossref.length} Crossref), ${problems.length} problem(s).`);
process.exit(problems.length ? 1 : 0);
