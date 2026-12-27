import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, keyOf } from './client';
import { startWorker } from './worker';

/** Minimal and broken configurations, each in its own Worker. */
let bare: Awaited<ReturnType<typeof startWorker>>;
let broken: typeof bare;
let owner: Client;
beforeAll(async () => {
  [bare, broken] = await Promise.all([startWorker({ PEPPER: 'another-pepper-0123456789', SETUP_CODE: 'first' }), startWorker({ SETUP_CODE: 'first' })]);
});
afterAll(() => Promise.all([bare?.stop(), broken?.stop()]));

describe('without optional secrets', () => {
  it('creates exactly one owner from the setup code, even under a race', async () => {
    const clients = Array.from({ length: 4 }, () => new Client(bare.url));
    const replies = await Promise.all(clients.map((c) => c.register({ setupCode: 'first' })));
    expect(replies.map((r) => r.status).sort()).toEqual([201, 403, 403, 403]);

    owner = clients[replies.findIndex((r) => r.status === 201)]!;
    expect((await owner.get('/health')).body.features).toEqual({ ai: false, usda: false, push: false });
    for (const path of ['coach', 'meal', 'meal-scan']) expect(await owner.post(`/ai/${path}`, { messages: [], context: '', lang: 'he' })).toMatchObject({ status: 503, body: { error: { code: 'ai_unavailable' } } });
    expect((await owner.get('/ai/usage')).body).toMatchObject({ used: 0, limit: 0 });
    expect(await owner.get('/push/key')).toMatchObject({ status: 503, body: { error: { code: 'push_unavailable' } } });

    // The daily sweep runs without touching live data.
    expect((await fetch(`${bare.url}/cdn-cgi/local/scheduled`)).status).toBe(200);
    expect((await owner.get('/auth/me')).status).toBe(200);
  });

  it('opens registration when the published catalog says so', async () => {
    const { body } = await owner.get('/catalog');
    expect((await new Client(bare.url).register({})).body.error.code).toBe('invite_required');
    expect((await owner.call('PUT', '/admin/catalog', { ...body, registration: 'open' })).status).toBe(200);
    expect((await new Client(bare.url).register({})).status).toBe(201);
  });

  it('accepts the setup code again once no administrator is left', async () => {
    expect((await owner.call('DELETE', '/account', { key: keyOf('password') })).status).toBe(200);
    expect((await new Client(bare.url).register({ setupCode: 'first' })).body.user.role).toBe('admin');
  });
});

describe('without PEPPER', () => {
  it('fails closed', async () => {
    const client = new Client(broken.url);
    expect(await client.get('/health')).toMatchObject({ status: 503, body: { ok: false } });
    expect(await client.register({ setupCode: 'first' })).toMatchObject({ status: 503, body: { error: { code: 'server_misconfigured' } } });
    expect((await client.get('/catalog')).status).toBe(503);
  });
});
