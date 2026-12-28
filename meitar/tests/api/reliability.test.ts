import { describe, expect, it } from 'vitest';
import { change, hlc, member, program, water } from './client';

const prefs = { lang: 'he', units: 'kg', theme: 'dark', restAutoStart: true, restSound: true, modules: { nutrition: true, recovery: true }, notify: {}, notifyTimes: { workout: '17:00', nutrition: '20:30', sleep: '08:30', water: [], weeklyDay: 6, weekly: '19:00' }, aiConsent: false, aiShare: { nutrition: true, recovery: true, body: true, limitations: true } };

describe('records of different app versions', () => {
  it('stores settings with and without the hidden home parts, and drops them when they are cleared', async () => {
    const user = await member(); const at = (ms: number, data: object) => change('prefs', data, { id: 'prefs', hlc: hlc(Date.now() + ms) });
    for (const [ms, homeHide] of [[1, undefined], [2, ['week', 'food']], [3, []], [4, undefined]] as const) {
      expect((await user.sync([at(ms, { ...prefs, homeHide })])).rejected).toEqual([]);
      expect(((await user.sync([], 0)).changes[0]!.data as { homeHide?: string[] }).homeHide).toEqual(homeHide);
    }
  });
  it('one record from a newer app is set aside alone; an unknown field never costs the record', async () => {
    const user = await member(); const good = water(100);
    const reply = await user.sync([change('prefs', { ...prefs, homeHide: ['unknown_part'] }, { id: 'prefs' }), change('water', { date: '2026-01-02', ml: 5, at: 1, mood: 'x' }, { id: 'extra' }), { ...good, id: 'kind', type: 'not_a_type' as never }, good]);
    expect(reply.rejected.map((r) => [r.id, r.code]).sort()).toEqual([['kind', 'invalid'], ['prefs', 'invalid']]);
    expect((await user.sync([], 0)).changes.map((c) => c.data)).toEqual([{ date: '2026-01-02', ml: 5, at: 1 }, good.data]);
  });
  it('takes a device’s whole copy again without a base, and reports no conflict', async () => {
    const user = await member(); const mine = water(100, { hlc: hlc(Date.now() - 5000, 'bbbbbbbb'), base: null }); await user.sync([mine]);
    const reply = await user.sync([water(200, { id: mine.id }), mine]); expect(reply.conflicts).toEqual([]); expect(reply.rejected).toEqual([]);
  });
});

it('accepts the largest request the app makes: 2 million characters of Hebrew', async () => {
  const user = await member(); const text = 'א'.repeat(100_000); // 200 KB each
  const reply = await user.sync(Array.from({ length: 20 }, (_, i) => change('message', { conversationId: 'c', at: 1, role: 'assistant', text: '', raw: text, via: 'ai', chips: [] }, { id: `m${i}` }))); // this test server gives an account less room than that, so the last ones wait
  expect(new Set(reply.rejected.map((r) => r.code))).toEqual(new Set(['quota']));
  let cursor = 0, seen = 0; for (;;) { const page = await user.sync([], cursor); seen += page.changes.length; cursor = page.cursor; if (!page.more) break; } expect(seen + reply.rejected.length).toBe(20); expect(seen).toBeGreaterThan(5);
});

it('links and lists of one person are invisible to another, and the link of a deleted account is dead', async () => {
  const [a, b] = [await member(), await member()]; const { code } = (await a.post('/shares', { ...program('secret note'), weight: 100, sessions: [1] })).body as { code: string };
  expect((await b.get('/shares')).body.shares).toEqual([]); expect((await b.get('/invites')).body.invites).toEqual([]); expect((await b.call('DELETE', `/shares/${code}`)).status).toBe(404);
  const seen = JSON.stringify((await b.get(`/shares/${code}`)).body); expect(seen).not.toMatch(/secret|weight|session|my-machine/);
  const { keyOf } = await import('./client'); expect((await a.call('DELETE', '/account', { key: keyOf('password') })).status).toBe(200); expect((await b.get(`/shares/${code}`)).status).toBe(404);
});
