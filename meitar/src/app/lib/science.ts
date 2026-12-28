import { useEffect, useState } from 'react';
import { z } from 'zod';
import { NewStudies, NewStudy, researchQuery } from '../../shared/research';
import type { ScienceSource } from '../../shared/science';
import { ApiError, api } from './api';
import { getKv, setKv } from './db';
let cache: ScienceSource[] | null = null;
/** ~135 KB, so it loads only where it is shown. */
export const loadSources = async () => (cache ??= (await import('../../shared/content/sources')).SOURCES);
export function useSources() { const [s, set] = useState(cache); useEffect(() => { if (!s) void loadSources().then(set); }, [s]); return s; }

/** A new study that the library already covers is shown from the library, with its reviewed limits. */
export const vetted = (s: Pick<NewStudy, 'pmid' | 'doi'>, have: ScienceSource[]) => have.find((x) => x.pmid === s.pmid || (!!s.doi && x.doi?.toLowerCase() === s.doi.toLowerCase()));
const FOUND = 'research.found';
/** Studies found on this device, so a citation can still be opened and checked later. */
export const foundStudies = async (): Promise<NewStudy[]> => z.array(NewStudy).catch([]).parse(await getKv(FOUND));
export async function searchStudies(q: string, signal?: AbortSignal) {
  const words = researchQuery(q); if (!words) throw new ApiError(400, 'bad_request', 'no topic words');
  const r = NewStudies.parse(await api(`/research/search?q=${encodeURIComponent(words)}`, { signal })); if (r.studies.length) await setKv(FOUND, [...r.studies, ...(await foundStudies()).filter((x) => !r.studies.some((y) => y.pmid === x.pmid))].slice(0, 80)); return r;
}
