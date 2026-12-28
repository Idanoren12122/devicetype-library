import type { ScienceSource } from '../science';

/** Sources behind the daily-energy method. Metadata and findings checked against the PubMed records. Meant to be spread into SOURCES. */
export const NUTRITION_SOURCES: ScienceSource[] = [
  {
    id: 'herrmann-2024-compendium',
    title: '2024 Adult Compendium of Physical Activities: A third update of the energy costs of human activities',
    authors: 'Herrmann SD, Willis EA, Ainsworth BE, et al.', year: 2024, journal: 'Journal of sport and health science',
    doi: '10.1016/j.jshs.2023.10.010', pmid: '38242596', url: 'https://pubmed.ncbi.nlm.nih.gov/38242596/',
    kind: 'systematic_review', topics: ['energy_expenditure'], goals: ['health', 'performance', 'recomposition'],
    finding: { he: 'טבלת עלות האנרגיה של 1,114 פעילויות למבוגרים. באתר הנלווה, אימון כוח של כמה תרגילים (8–15 חזרות) רשום כ־3.5 MET והליכה מתונה כ־3.8 MET.', en: 'Energy costs of 1,114 adult activities. The companion site lists multi-exercise resistance training (8–15 reps) at 3.5 METs and moderate walking at 3.8 METs.' },
    limitations: { he: 'ערכים ממוצעים שלא נועדו לאדם יחיד. 202 מהערכים משוערים ולא נמדדו.', en: 'Average values, not individual ones. 202 of them are estimated rather than measured.' },
    population: { he: 'מבוגרים בני 19–59.', en: 'Adults aged 19–59.' },
    trainingStatus: 'mixed', n: '701 papers', certainty: 'moderate', conflicts: null, disagreesWith: [], checkedAt: '2026-12-27',
  },
  {
    id: 'hall-2011-energy-imbalance',
    title: 'Quantification of the effect of energy imbalance on bodyweight',
    authors: 'Hall KD, Sacks G, Chandramohan D, et al.', year: 2011, journal: 'Lancet',
    doi: '10.1016/S0140-6736(11)60812-X', pmid: '21872751', url: 'https://pubmed.ncbi.nlm.nih.gov/21872751/',
    kind: 'validation', topics: ['energy', 'energy_expenditure'], goals: ['recomposition', 'health'],
    finding: { he: 'המשקל מגיב לאט לשינוי באכילה, עם זמן מחצית של כשנה. לכן קצב השינוי בשבועות הראשונים לא נמשך לאורך זמן. זה המודל שמאחורי מתכנן המשקל של NIDDK.', en: 'Body weight responds slowly to a change in intake, with a half-time of about a year, so the pace of the first weeks does not last. This is the model behind the NIDDK planner.' },
    limitations: { he: 'מודל מתמטי שמכויל לממוצע אוכלוסייה. לא נבנה סביב אימוני כוח.', en: 'A mathematical model tuned to population averages. Not built around resistance training.' },
    population: { he: 'מבוגרים, מודל של אוכלוסיית ארצות הברית.', en: 'Adults, modelled on the US population.' },
    trainingStatus: 'not_applicable', n: null, certainty: 'moderate', conflicts: null, disagreesWith: [], checkedAt: '2026-12-27',
  },
  {
    id: 'tudor-locke-2004-steps',
    title: 'How many steps/day are enough? Preliminary pedometer indices for public health',
    authors: 'Tudor-Locke C, Bassett DR Jr', year: 2004, journal: 'Sports medicine',
    doi: '10.2165/00007256-200434010-00001', pmid: '14715035', url: 'https://pubmed.ncbi.nlm.nih.gov/14715035/',
    kind: 'narrative_review', topics: ['energy_expenditure', 'health'], goals: ['health'],
    finding: { he: '5,000–7,499 צעדים ביום אופייניים ליום רגיל בלי ספורט, ופחות מ־5,000 ליום יושבני.', en: '5,000–7,499 steps a day are typical of daily life without sport, and fewer than 5,000 of a sedentary day.' },
    limitations: { he: 'מדדים ראשוניים שהוצעו על בסיס ראיות חלקיות. צעדים לא מודדים קלוריות.', en: 'Preliminary indices proposed from fragmented evidence. Steps do not measure calories.' },
    population: { he: 'מבוגרים בריאים.', en: 'Healthy adults.' },
    trainingStatus: 'not_applicable', n: null, certainty: 'low', conflicts: null, disagreesWith: [], checkedAt: '2026-12-27',
  },
];
/** An institutional report without a DOI or PMID, linked as is. */
export const FAO_REPORT = { title: 'FAO/WHO/UNU 2001, Human energy requirements, chapter 5', url: 'https://www.fao.org/4/y5686e/y5686e07.htm' } as const;
/** Source ids shown under "How we calculated". */
export const ENERGY_REFS = ['mifflin-1990-ree', 'frankenfield-2005-equations', 'murphy-2022-deficit', 'garthe-2011-loss-rate', 'helms-2023-surplus', 'morton-2018-protein', 'jager-2017-issn-protein', 'whittaker-2021-low-fat'] as const;
