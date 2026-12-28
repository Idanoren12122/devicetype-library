/**
 * Studies from PubMed, read through Europe PMC's REST service because one call returns abstracts and publication types.
 * https://europepmc.org/RestfulWebService . Free, no key. Only the search words leave the server, never who asked.
 */
import { Hono } from 'hono';
import { NewStudy, researchQuery } from '../shared/research';
import { requireUser } from './auth';
import { ApiError, DAY, type AppEnv, type Env } from './env';
import { getJson, readCache, writeCache } from './foods';
import { limit } from './ratelimit';

const REVIEWS = '(PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Systematic Review")';
const TRIALS = 'PUB_TYPE:"Randomized Controlled Trial"';
/** Keeps "sleep" or "protein" about training rather than about medicine in general. */
const FIELD = `(${['resistance training', 'strength training', 'exercise', 'athletes', 'hypertrophy', 'body composition'].map((x) => `TITLE_ABS:"${x}"`).join(' OR ')})`;
const PAGE = 6;

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'" };
const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&(?:lt|gt|amp|quot|#39);/g, (x) => ENTITIES[x]!).replace(/\s+/g, ' ').replace(/ ([.,;:)])/g, '$1').trim();
const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);

/** The section the authors call a conclusion, or the last two sentences. Always their words. */
export function conclusionOf(abstract: string): string {
  const parts = [...abstract.matchAll(/<h4>([^<]*)<\/h4>([\s\S]*?)(?=<h4>|$)/gi)];
  const own = parts.findLast((p) => /conclusion|interpretation|practical application/i.test(p[1]!));
  if (own && plain(own[2]!)) return cut(plain(own[2]!), 900);
  const text = plain(abstract).replace(/\s*(?:Systematic Review Registration|Trial registration|PROSPERO|Clinical trial)\b.*$/i, '');
  return cut((text.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]?/g) ?? [text]).slice(-2).join('').trim(), 900);
}

/** The record is outside text: only checked fields pass, and withdrawn or doubted papers are dropped. */
export function toStudy(r: Record<string, any>): NewStudy | null {
  const types = (Array.isArray(r.pubTypeList?.pubType) ? r.pubTypeList.pubType : []).map((x: unknown) => String(x).toLowerCase());
  const notes = (Array.isArray(r.commentCorrectionList?.commentCorrection) ? r.commentCorrectionList.commentCorrection : []).map((x: { type?: unknown }) => String(x?.type));
  if (types.some((x: string) => /retract/.test(x)) || notes.some((x: string) => /^(retraction|expression of concern)/i.test(x))) return null;
  const kind = types.some((x: string) => x === 'meta-analysis') ? 'meta_analysis' : types.some((x: string) => /^systematic.review$/.test(x)) ? 'systematic_review' : types.includes('randomized controlled trial') ? 'rct' : null;
  if (r.source !== 'MED' || !kind || typeof r.abstractText !== 'string') return null;
  const doi = typeof r.doi === 'string' && /^10\.\d{4,9}\/\S{1,190}$/.test(r.doi) ? r.doi : null;
  const parsed = NewStudy.safeParse({ pmid: String(r.pmid ?? ''), doi, title: cut(plain(String(r.title ?? '')).replace(/\.$/, ''), 500), authors: cut(plain(String(r.authorString ?? '')).replace(/\.$/, ''), 300),
    year: Number(r.pubYear), journal: cut(plain(String(r.journalInfo?.journal?.title ?? '')), 200), kind, conclusion: conclusionOf(r.abstractText) });
  return parsed.success && parsed.data.conclusion ? parsed.data : null;
}

async function find(env: Env, words: string[], type: string) {
  const query = `${words.map((w) => `TITLE_ABS:"${w}"`).join(' AND ')} AND ${FIELD} AND ${type} AND SRC:MED AND HAS_ABSTRACT:Y NOT PUB_TYPE:"Retracted Publication"`;
  const params = new URLSearchParams({ query, format: 'json', resultType: 'core', pageSize: String(PAGE) });
  const data = await getJson(`${env.EPMC_URL ?? 'https://www.ebi.ac.uk/europepmc/webservices/rest'}/search?${params}`);
  const list = (data?.resultList as { result?: unknown } | undefined)?.result;
  if (!Array.isArray(list)) throw new Error('unexpected reply');
  return list.map((x) => toStudy(x)).filter((x): x is NewStudy => x !== null);
}

export const research = new Hono<AppEnv>().use(requireUser).get('/search', async (c) => {
  const query = researchQuery((c.req.query('q') ?? '').slice(0, 200));
  if (!query) throw new ApiError(400, 'bad_request', 'Search with English topic words.');
  await limit(c, ['research_user', c.get('user').id]);
  const key = `v1|research|${query}`;
  const cached = await readCache<{ studies: NewStudy[]; query: string }>(c.env, key);
  if (cached) return c.json(cached);
  try {
    const words = query.split(' ');
    const studies = await find(c.env, words, REVIEWS);
    // Single trials only when reviews are scarce: a review weighs more than one trial.
    if (studies.length < 3) studies.push(...(await find(c.env, words, TRIALS)).filter((x) => !studies.some((y) => y.pmid === x.pmid)).slice(0, PAGE - studies.length));
    const result = { studies, query };
    await writeCache(c.env, key, result, studies.length ? 14 * DAY : DAY);
    return c.json(result);
  } catch {
    throw new ApiError(502, 'research_unavailable', 'The study database did not answer. Try again.');
  }
});
