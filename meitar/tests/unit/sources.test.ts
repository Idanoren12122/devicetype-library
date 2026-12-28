import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOURCES } from '../../src/shared/content/sources';
import type { Topic } from '../../src/shared/science';
import { GOALS } from '../../src/shared/model';

// Record<Topic, …> makes the type checker fail when a topic is added but not listed here.
const TOPICS = Object.keys({
  volume: 1, frequency: 1, rep_range: 1, failure: 1, rest: 1, progression: 1, exercise_order: 1, exercise_selection: 1,
  rom: 1, warmup: 1, deload: 1, strength: 1, endurance: 1, mobility: 1, health: 1, protein: 1, energy: 1, recomposition: 1,
  hydration: 1, supplements: 1, sleep: 1, recovery: 1, energy_expenditure: 1, youth: 1, body_composition: 1, fiber: 1,
} satisfies Record<Topic, 1>) as Topic[];
const byId = new Map(SOURCES.map((s) => [s.id, s]));

describe('science sources', () => {
  it('has unique ids, pmids and dois', () => {
    for (const key of ['id', 'pmid', 'doi'] as const) {
      const v = SOURCES.map((s) => s[key]).filter((x) => x !== null);
      expect(new Set(v).size, key).toBe(v.length);
    }
  });

  it('identifies every source by doi or pmid, with a matching url', () => {
    for (const s of SOURCES) {
      expect(s.doi ?? s.pmid, s.id).toBeTruthy();
      expect(s.url, s.id).toBe(s.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/` : `https://doi.org/${s.doi}`);
      expect(s.checkedAt, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('links disagreements both ways', () => {
    for (const s of SOURCES) for (const other of s.disagreesWith) {
      expect(other, s.id).not.toBe(s.id);
      expect(byId.get(other)?.disagreesWith, `${s.id} ↔ ${other}`).toContain(s.id);
    }
  });

  it('has Hebrew and English text everywhere', () => {
    for (const s of SOURCES) for (const t of [s.finding, s.limitations, s.population, ...(s.conflicts ? [s.conflicts] : [])]) {
      expect(t.he, s.id).toMatch(/[א-ת]/);
      expect(t.en.trim(), s.id).not.toBe('');
      expect(t.en, s.id).not.toMatch(/[א-ת]/);
    }
  });

  it('covers every topic and goal', () => {
    for (const t of TOPICS) expect(SOURCES.some((s) => s.topics.includes(t)), t).toBe(true);
    for (const g of GOALS) expect(SOURCES.some((s) => s.goals.includes(g)), g).toBe(true);
  });

  it('only cites known ids in the science policy', () => {
    const doc = readFileSync(new URL('../../docs/SCIENCE_POLICY.md', import.meta.url), 'utf8');
    const cited = [...doc.matchAll(/`([a-z]+(?:-[a-z]+)*-\d{4}-[a-z-]+)`/g)].map((m) => m[1]!);
    expect(cited.length).toBeGreaterThan(0);
    for (const id of cited) expect(byId.has(id), id).toBe(true);
  });
});

it('every engine reference points at a real source', async () => {
  const { REFS } = await import('../../src/shared/content/refs'); const { SOURCES: all } = await import('../../src/shared/content/sources'); const ids = new Set(all.map((x) => x.id));
  for (const [rule, list] of Object.entries(REFS)) { expect(list.length, rule).toBeGreaterThan(0); for (const id of list) expect(ids.has(id), id).toBe(true); }
});
