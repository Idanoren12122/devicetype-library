import type { Goal, L10n } from './model';

export type SourceKind = 'meta_analysis' | 'systematic_review' | 'rct' | 'position_stand' | 'observational' | 'narrative_review' | 'validation' | 'guideline';
export type Topic =
  | 'volume' | 'frequency' | 'rep_range' | 'failure' | 'rest' | 'progression' | 'exercise_order' | 'exercise_selection'
  | 'rom' | 'warmup' | 'deload' | 'strength' | 'endurance' | 'mobility' | 'health' | 'protein' | 'energy' | 'recomposition'
  | 'hydration' | 'supplements' | 'sleep' | 'recovery' | 'energy_expenditure' | 'youth' | 'body_composition' | 'fiber';

export interface ScienceSource {
  id: string; // e.g. "schoenfeld-2017-volume"
  title: string;
  authors: string;
  year: number;
  journal: string;
  doi: string | null;
  pmid: string | null;
  url: string;
  kind: SourceKind;
  topics: Topic[];
  goals: Goal[];
  finding: L10n;
  limitations: L10n;
  population: L10n;
  /** e.g. "untrained", "trained", "mixed" */
  trainingStatus: 'untrained' | 'trained' | 'mixed' | 'not_applicable';
  n: string | null; // sample size as reported, or null
  certainty: 'low' | 'moderate' | 'high'; // our judgement, explained in limitations
  conflicts: L10n | null; // declared competing interests, if stated in the abstract/record
  /** Source ids whose conclusions pull the other way. */
  disagreesWith: string[];
  checkedAt: string; // YYYY-MM-DD that metadata was verified against PubMed/Crossref
}
