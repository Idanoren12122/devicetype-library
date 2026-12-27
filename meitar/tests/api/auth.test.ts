import { describe, expect, inject, it } from 'vitest';
import { Client, keyOf, member, ownerClient, uniqueName } from './client';

const NEW = keyOf('new password');

describe('accounts', () => {
  it('registers with an invitation, signs out and in', async () => {
    const user = await member();
    expect((await user.get('/auth/me')).body.user).toEqual({ id: user.id, username: user.username, name: `Name ${user.username}`, role: 'user' });

    const old = user.cookie;
    expect((await user.post('/auth/logout')).status).toBe(200);
    expect(user.cookie).toBe('');
    user.cookie = old;
    expect((await user.get('/auth/me')).status).toBe(401);

    user.cookie = '';
    const login = await user.call('POST', '/auth/login', { username: user.username.toUpperCase(), key: keyOf('password') });
    expect(login.status).toBe(200);
    const cookie = login.headers.getSetCookie()[0]!;
    expect(cookie).toMatch(/^meitar=[\w-]{43};/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect((await user.get('/auth/me')).status).toBe(200);
  });

  it('answers the same for an unknown username and a wrong password', async () => {
    const user = await member();
    const wrong = await new Client().post('/auth/login', { username: user.username, key: NEW });
    const unknown = await new Client().post('/auth/login', { username: uniqueName(), key: NEW });
    expect(wrong.status).toBe(401);
    expect(unknown).toMatchObject({ status: 401, body: wrong.body });
  });

  it('changes the password and signs out other devices only', async () => {
    const user = await member();
    const other = new Client();
    await other.post('/auth/login', { username: user.username, key: keyOf('password') });
    expect((await user.post('/auth/password', { key: NEW, newKey: NEW })).status).toBe(403);
    expect((await user.post('/auth/password', { key: keyOf('password'), newKey: NEW })).status).toBe(200);
    expect((await user.get('/auth/me')).status).toBe(200);
    expect((await other.get('/auth/me')).status).toBe(401);
    expect((await other.post('/auth/login', { username: user.username, key: keyOf('password') })).status).toBe(401);
    expect((await other.post('/auth/login', { username: user.username, key: NEW })).status).toBe(200);
  });

  it('recovers once per recovery code and revokes every session', async () => {
    const user = await member();
    const body = { username: user.username, recoveryKey: keyOf('recovery'), newKey: NEW, newRecoveryKey: keyOf('recovery 2') };
    const fresh = [new Client(), new Client()];
    const replies = await Promise.all(fresh.map((c) => c.post('/auth/recover', body)));
    expect(replies.map((r) => r.status).sort()).toEqual([200, 401]);
    expect((await user.get('/auth/me')).status).toBe(401);
    expect((await fresh[replies.findIndex((r) => r.status === 200)]!.get('/auth/me')).status).toBe(200);
    expect((await new Client().post('/auth/recover', body)).status).toBe(401);
    expect((await new Client().post('/auth/login', { username: user.username, key: NEW })).status).toBe(200);
  });

  it('refuses the setup code while an administrator exists', async () => {
    expect((await new Client().register({ setupCode: inject('setupCode') })).body.error.code).toBe('bad_setup_code');
    expect((await new Client().register({ setupCode: 'wrong' })).body.error.code).toBe('bad_setup_code');
    expect((await (await ownerClient()).get('/auth/me')).body.user.role).toBe('admin');
  });

  it('rejects bad input without echoing it', async () => {
    const reply = await new Client().post('/auth/register', { username: 'a b', name: 'x', key: 'hunter2', recoveryKey: keyOf('r') });
    expect(reply.status).toBe(400);
    expect(JSON.stringify(reply.body)).not.toContain('hunter2');
    expect((await new Client().call('POST', '/auth/login', '{oops')).body.error.code).toBe('bad_json');
  });
});

describe('invitations', () => {
  it('are required, limited in uses even under a race, and only cover successful registrations', async () => {
    const owner = await ownerClient();
    expect((await new Client().register({})).body.error.code).toBe('invite_required');
    expect((await new Client().register({ inviteCode: 'nope' })).body.error.code).toBe('bad_invite');

    const { body: invite } = await owner.post('/invites', { maxUses: 2 });
    expect((await new Client().get(`/invites/${invite.code}`)).body).toEqual({ valid: true, from: 'Owner' });
    // A taken username must not burn a use, nor be revealed without a valid invitation.
    expect((await new Client().register({ inviteCode: invite.code }, 'owner')).body.error.code).toBe('username_taken');
    expect((await new Client().register({ inviteCode: 'nope' }, 'owner')).body.error.code).toBe('bad_invite');

    const replies = await Promise.all(Array.from({ length: 6 }, () => new Client().register({ inviteCode: invite.code })));
    expect(replies.filter((r) => r.status === 201)).toHaveLength(2);
    expect(replies.filter((r) => r.body.error?.code === 'bad_invite')).toHaveLength(4);
    expect((await owner.get('/invites')).body.invites.find((i: { code: string }) => i.code === invite.code)).toMatchObject({ uses: 2, maxUses: 2 });
    expect((await new Client().get(`/invites/${invite.code}`)).body).toEqual({ valid: false, from: null });
  });

  it('can only be deleted by their owner', async () => {
    const [a, b] = [await member(), await member()];
    const { code } = (await a.post('/invites')).body;
    expect((await b.call('DELETE', `/invites/${code}`)).status).toBe(404);
    expect((await b.get('/invites')).body.invites).toEqual([]);
    expect((await a.call('DELETE', `/invites/${code}`)).status).toBe(200);
    expect((await new Client().register({ inviteCode: code })).body.error.code).toBe('bad_invite');
  });
});

describe('request protection', () => {
  it('needs the custom header and a same-origin Origin on writes', async () => {
    const user = await member();
    const attempt = (headers: Record<string, string>) => user.call('POST', '/sync', { cursor: 0, changes: [] }, headers);
    expect((await attempt({ 'X-Meitar': '' })).body.error.code).toBe('csrf');
    expect((await attempt({ Origin: 'https://evil.example' })).body.error.code).toBe('csrf');
    expect((await attempt({ Origin: 'null' })).body.error.code).toBe('csrf');
    expect((await attempt({})).status).toBe(200);
  });

  it('limits attempts per account and address', async () => {
    const user = await member();
    const attacker = new Client();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await attacker.post('/auth/login', { username: user.username, key: NEW })).status);
    expect(statuses).toEqual([...Array(10).fill(401), 429]);
    const blocked = await attacker.post('/auth/login', { username: user.username, key: keyOf('password') });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // The real owner, elsewhere, still gets in.
    expect((await new Client().post('/auth/login', { username: user.username, key: keyOf('password') })).status).toBe(200);
  });

  it('sends security headers for the API and the app shell', async () => {
    const base = inject('baseUrl');
    const api = await fetch(`${base}/api/health`);
    expect(await api.json()).toMatchObject({ ok: true, features: { ai: true, usda: true, push: true } });
    expect(api.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect((await fetch(`${base}/api/none`)).headers.get('x-content-type-options')).toBe('nosniff');
    const shell = await fetch(`${base}/some/route`, { headers: { 'Sec-Fetch-Mode': 'navigate' } });
    expect(await shell.text()).toContain('<title>Meitar</title>');
    expect(shell.headers.get('content-security-policy')).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(shell.headers.get('permissions-policy')).toContain('camera=(self)');
  });
});
