import { describe, expect, inject, it } from 'vitest';
import { NewStudies } from '../../src/shared/research';
import { Client, member } from './client';

const hits = async (needle: string) => ((await (await fetch(`${inject('mockUrl')}/_log?contains=${encodeURIComponent(needle)}`)).json()) as { headers: Record<string, string>; path: string }[]);

describe('live study search', () => {
  it('returns only checkable reviews first, then trials, and drops withdrawn or doubted papers', async () => {
    const user = await member();
    const { body } = await user.get('/research/search?q=rest+interval+uniqa');
    expect(NewStudies.safeParse(body).success).toBe(true);
    expect(body.studies.map((s: { pmid: string }) => s.pmid)).toEqual(['401', '409', '501']);
    expect(body.studies[0]).toEqual({ pmid: '401', doi: '10.1000/x401', title: 'Study <b> 401', authors: 'Levi A, Cohen B', year: 2025, journal: 'J Test', kind: 'meta_analysis', conclusion: 'Longer rest helped a little.' });
    expect(body.studies[1]).toMatchObject({ doi: null, kind: 'systematic_review' });
    expect(body.studies[2]).toMatchObject({ kind: 'rct', conclusion: 'Second was 3.5 kg. Third.' });
  });

  it('sends topic words only, never who asked, and caches', async () => {
    const user = await member();
    for (let i = 0; i < 2; i++) expect((await user.get(`/research/search?q=${encodeURIComponent('my name is me@home.com, 83.5 kg: uniqb" OR SRC:PPR שינה')}`)).status).toBe(200);
    const log = await hits('uniqb');
    expect(log).toHaveLength(2); // reviews and trials, once
    const sent = decodeURIComponent(log[0]!.path.replace(/\+/g, ' '));
    expect(sent).not.toMatch(/home\.com|83|uniqb"? OR SRC:PPR/);
    expect(sent).toContain('TITLE_ABS:"sleep"');
    expect(Object.keys(log[0]!.headers).join()).not.toMatch(/cookie|account|forwarded/);
  });

  it('says so when the database fails, and invents nothing', async () => {
    const user = await member();
    expect(await user.get('/research/search?q=brokenpmc')).toMatchObject({ status: 502, body: { error: { code: 'research_unavailable' } } });
    expect((await user.get('/research/search?q=oddpmc')).status).toBe(502);
    expect((await user.get(`/research/search?q=${encodeURIComponent('משהו אחר')}`)).status).toBe(400);
    expect((await new Client().get('/research/search?q=sleep')).status).toBe(401);
  });
});
