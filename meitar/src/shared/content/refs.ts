/** Which vetted sources back which engine rule. Ids are checked against SOURCES in tests. */
export const REFS: Record<'progression' | 'plateau' | 'frequency' | 'volume' | 'energy' | 'rest' | 'reps' | 'failure' | 'sleep' | 'protein', string[]> = {
  progression: ['plotkin-2022-progression', 'chaves-2024-progression', 'kassiano-2026-overload'],
  plateau: ['acsm-2026-position', 'pelland-2026-dose-response'],
  frequency: ['schoenfeld-2019-frequency', 'moran-navarro-2017-recovery'],
  volume: ['pelland-2026-dose-response', 'remmert-2026-per-session', 'baz-valle-2022-volume'],
  energy: ['murphy-2022-deficit', 'garthe-2011-loss-rate', 'helms-2023-surplus'],
  rest: ['singer-2024-rest', 'schoenfeld-2016-rest'],
  reps: ['lopez-2021-load', 'cumming-2025-load-trained', 'schoenfeld-2021-continuum'],
  failure: ['robinson-2024-proximity', 'refalo-2023-proximity', 'grgic-2022-failure'],
  sleep: ['craven-2022-sleep-loss', 'knowles-2018-sleep-strength', 'lamon-2021-sleep-mps'],
  protein: ['morton-2018-protein', 'nunes-2022-protein', 'jager-2017-issn-protein'],
};
