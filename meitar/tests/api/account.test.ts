import { describe, expect, inject, it } from 'vitest';
import { Client, change, keyOf, member, ownerClient, program, water } from './client';

describe('shared programs', () => {
  it('drop notes, machines and unknown fields, and are readable by code only', async () => {
    const [a, b] = [await member(), await member()];
    const { status, body } = await a.post('/shares', { ...program('knee surgery'), bodyWeight: 81.5 });
    expect(status).toBe(201);
    const shared = await new Client().get(`/shares/${body.code}`);
    expect(shared.body.from).toBe(`Name ${a.username}`);
    expect(shared.body.program.days[0].items[0]).toMatchObject({ exerciseId: 'bench', sets: 3, note: '', machineId: null });
    expect(JSON.stringify(shared.body)).not.toMatch(/knee|81\.5|my-machine/);

    expect((await b.get('/shares')).body.shares).toEqual([]);
    expect((await b.call('DELETE', `/shares/${body.code}`)).status).toBe(404);
    expect((await a.get('/shares')).body.shares).toMatchObject([{ code: body.code, name: 'Push' }]);
    expect((await a.call('DELETE', `/shares/${body.code}`)).status).toBe(200);
    expect((await new Client().get(`/shares/${body.code}`)).status).toBe(404);
    expect((await a.post('/shares', { v: 1 })).status).toBe(400);
  });
});

describe('what a shared program can carry', () => {
  it('is structure only, whatever the client sends', async () => {
    const user = await member();
    const secret = 'LEAKED';
    const base = program(secret);
    const custom = {
      name: { he: 'לחיצה', en: 'Press' }, aliases: [secret], pattern: 'horizontal_press', compound: true, unilateral: false, equipment: ['barbell'], primary: ['chest'], secondary: [], stresses: [],
      stability: 3, load: 'total', increment: 2.5, cues: { he: [secret], en: [secret] }, mistakes: { he: [secret], en: [] }, alternatives: [], gym: secret,
    };
    const item = { ...base.days[0]!.items[0]!, exerciseId: 'mine', weight: 77.7, limits: [secret], gymName: secret };
    const { status, body } = await user.post('/shares', {
      ...base, days: [{ ...base.days[0]!, notes: secret, items: [item] }], exercises: { mine: custom, [`${secret}-unused`]: custom }, profile: { limits: [secret] }, sessions: [secret],
    });
    expect(status).toBe(201);
    const { program: shared } = (await new Client().get(`/shares/${body.code}`)).body;
    expect(JSON.stringify(shared)).not.toMatch(/LEAKED|77\.7|my-machine/);
    expect(Object.keys(shared)).toEqual(['v', 'name', 'kind', 'days', 'exercises']);
    expect(Object.keys(shared.days[0].items[0]).sort()).toEqual(['exerciseId', 'id', 'machineId', 'note', 'repMax', 'repMin', 'restSec', 'rir', 'sets', 'warmup']);
    expect(Object.keys(shared.exercises)).toEqual(['mine']);
  });

  it('stops working the moment an invitation or share is withdrawn', async () => {
    const user = await member();
    const { code } = (await user.post('/invites')).body;
    expect((await new Client().get(`/invites/${code}`)).body.valid).toBe(true);
    expect((await user.call('DELETE', `/invites/${code}`)).status).toBe(200);
    expect((await new Client().get(`/invites/${code}`)).body).toEqual({ valid: false, from: null });
    expect((await new Client().register({ inviteCode: code })).status).toBe(403);
  });
});

describe('export and deletion', () => {
  it('exports everything and then removes it', async () => {
    const user = await member();
    await user.sync([water(321), { ...water(1), deleted: true, data: null }]);
    const share = (await user.post('/shares', program())).body.code;
    const invite = (await user.post('/invites')).body.code;
    const at = Date.now() + 3_600_000;
    await user.call('PUT', '/push/schedule', { at: [at] });
    await user.post('/push/subscription', { endpoint: `${inject('mockUrl')}/push/${user.username}` });

    const dump = (await user.get('/account/export')).body;
    expect(dump.account).toMatchObject({ id: user.id, username: user.username });
    expect(dump.records).toHaveLength(2);
    expect(dump.records[0].data.ml).toBe(321);
    expect(dump.shares[0].code).toBe(share);
    expect(dump.invites[0].code).toBe(invite);
    expect(dump.push.schedule).toEqual([at]);
    expect(dump.push.subscriptions).toHaveLength(1);
    expect(JSON.stringify(dump)).not.toMatch(/hash|salt/);

    expect((await user.call('DELETE', '/account', { key: keyOf('wrong') })).status).toBe(403);
    const cookie = user.cookie;
    expect((await user.call('DELETE', '/account', { key: keyOf('password') })).status).toBe(200);
    user.cookie = cookie;
    expect((await user.get('/auth/me')).status).toBe(401);
    expect((await new Client().get(`/shares/${share}`)).status).toBe(404);
    expect((await new Client().get(`/invites/${invite}`)).body.valid).toBe(false);
    expect((await new Client().post('/auth/login', { username: user.username, key: keyOf('password') })).status).toBe(401);
    const owner = await ownerClient();
    expect(JSON.stringify((await owner.get('/admin/users')).body)).not.toContain(user.id);
  });

  it('streams an export larger than one page', async () => {
    const user = await member();
    for (let i = 0; i < 3; i++) await user.sync(Array.from({ length: 400 }, () => water(1)));
    const dump = (await user.get('/account/export')).body;
    expect(new Set(dump.records.map((r: { id: string }) => r.id)).size).toBe(1200);
  });
});

describe('administration', () => {
  it('is closed to members and visitors', async () => {
    const user = await member();
    for (const [method, path] of [['GET', 'overview'], ['GET', 'users'], ['GET', 'errors'], ['PUT', 'catalog'], ['POST', `users/${user.id}/disabled`]] as const) {
      const body = method === 'GET' ? undefined : {};
      expect((await user.call(method, `/admin/${path}`, body)).status).toBe(403);
      expect((await new Client().call(method, `/admin/${path}`, body)).status).toBe(401);
    }
  });

  it('shows metadata, never what people logged', async () => {
    const user = await member();
    const secret = 'zz-private-note';
    await user.sync([change('exerciseNote', { exerciseId: 'e', machineId: null, text: secret, at: 1 })]);
    await user.post('/shares', { ...program(), name: secret });
    const owner = await ownerClient();
    const replies = await Promise.all(['overview', 'users', 'errors'].map((p) => owner.get(`/admin/${p}`)));
    for (const reply of replies) {
      expect(reply.status).toBe(200);
      expect(JSON.stringify(reply.body)).not.toContain(secret);
    }
    const row = replies[1]!.body.users.find((u: { id: string }) => u.id === user.id);
    expect(Object.keys(row).sort()).toEqual(['bytes', 'createdAt', 'disabled', 'id', 'name', 'role', 'seenAt', 'username']);
  });

  it('has no way to reach the records of a person', async () => {
    const [user, owner] = [await member(), await ownerClient()];
    await user.sync([water(4321, { id: `private-${user.username}` })]);
    for (const path of ['', '/records', '/export', '/sync', '/conversations']) expect((await owner.get(`/admin/users/${user.id}${path}`)).status).toBe(404);
    expect(JSON.stringify((await owner.get(`/account/export?userId=${user.id}`)).body)).not.toContain(user.username);
    expect(JSON.stringify((await owner.post('/sync', { cursor: 0, changes: [], userId: user.id })).body)).not.toContain(user.username);
  });

  it('disables an account at once and records it', async () => {
    const [user, owner] = [await member(), await ownerClient()];
    expect((await owner.post(`/admin/users/${owner.id}/disabled`, { disabled: true })).status).toBe(400);
    expect((await owner.post(`/admin/users/${user.id}/disabled`, { disabled: true })).status).toBe(200);
    expect((await user.get('/auth/me')).status).toBe(401);
    expect((await user.post('/auth/login', { username: user.username, key: keyOf('password') })).body.error.code).toBe('account_disabled');
    await owner.post(`/admin/users/${user.id}/disabled`, { disabled: false });
    expect((await user.post('/auth/login', { username: user.username, key: keyOf('password') })).status).toBe(200);
    const { audit } = (await owner.get('/admin/overview')).body;
    expect(audit.filter((a: { targetId: string }) => a.targetId === user.id).map((a: { action: string }) => a.action)).toEqual(['user.enable', 'user.disable']);
  });

  it('publishes the catalog with version checks and an ETag', async () => {
    const owner = await ownerClient();
    const first = await new Client().get('/catalog');
    expect(first.body).toMatchObject({ version: 1, registration: 'invite', templates: [] });
    const next = { ...first.body, announcement: { he: 'שלום', en: 'Hi' }, templates: [{ id: 't', description: { he: '', en: '' }, program: program('private') }] };
    const published = await owner.call('PUT', '/admin/catalog', next);
    expect(published).toMatchObject({ status: 200, body: { version: 2 } });
    expect((await owner.call('PUT', '/admin/catalog', next)).status).toBe(409);
    expect((await owner.call('PUT', '/admin/catalog', { version: 2 })).status).toBe(400);

    const live = await new Client().get('/catalog', { 'If-None-Match': first.headers.get('etag')! });
    expect(live.status).toBe(200);
    expect(live.body.announcement.en).toBe('Hi');
    expect(JSON.stringify(live.body)).not.toContain('private');
    expect((await new Client().get('/catalog', { 'If-None-Match': live.headers.get('etag')! })).status).toBe(304);

    // A template's number follows its program: not the text around it, not what the client claims, not a detour.
    const [template] = live.body.templates;
    expect(template.version).toBe(1);
    const publish = async (templates: object[]) => {
      const { body } = await new Client().get('/catalog');
      return (await owner.call('PUT', '/admin/catalog', { ...body, templates })).body.templates.map((t: { version: number }) => t.version);
    };
    expect(await publish([{ ...template, version: 9, description: { he: 'א', en: 'A' } }])).toEqual([1]);
    const changed = { ...template, program: { ...template.program, name: 'Push 2' } };
    expect(await publish([changed, { ...template, id: 'other' }])).toEqual([2, 1]);
    expect(await publish([])).toEqual([]);
    expect(await publish([changed])).toEqual([3]);
  });
});

describe('error reports', () => {
  it('are scrubbed, grouped and rate limited', async () => {
    const client = new Client();
    const report = {
      name: 'TypeError', version: '0.1.0', where: '/history?ex=bench#x', extra: 'SECRET-EXTRA',
      message: `Cannot read "my squat note" of 82.5 kg set 3f0e8c1e-1f7d-4a51-9c30-0e6f3a0a1b2c for dana@example.com כאב ברך`,
    };
    for (let i = 0; i < 2; i++) expect((await client.post('/errors', { ...report, message: report.message.replace('82.5', String(80 + i)) })).status).toBe(202);
    const { errors } = (await (await ownerClient()).get('/admin/errors')).body;
    const row = errors.find((e: { name: string }) => e.name === 'TypeError');
    expect(row).toMatchObject({ count: 2, version: '0.1.0', where: '/history?' });
    expect(row.message).toBe('Cannot read <text> of # set <id> for <email> ?');
    expect(JSON.stringify(errors)).not.toMatch(/SECRET|squat|dana|ברך|82\.5/);

    await client.post('/errors', { ...report, name: 'LinkError', where: '/s/jspzhdgcwxqb' });
    const again = (await (await ownerClient()).get('/admin/errors')).body.errors;
    expect(again.find((e: { name: string }) => e.name === 'LinkError').where).toBe('/s/:code');

    let status = 0;
    for (let i = 0; i < 9; i++) status = (await client.post('/errors', report)).status;
    expect(status).toBe(429);
  });
});
