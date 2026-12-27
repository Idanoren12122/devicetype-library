import { useEffect, useState } from 'react';
import type { ScienceSource } from '../../shared/science';
let cache: ScienceSource[] | null = null;
/** ~135 KB, so it loads only where it is shown. */
export const loadSources = async () => (cache ??= (await import('../../shared/content/sources')).SOURCES);
export function useSources() { const [s, set] = useState(cache); useEffect(() => { if (!s) void loadSources().then(set); }, [s]); return s; }
