import { describe, expect, inject, it } from 'vitest';
import { Food } from '../../src/shared/model';
import { Client, member } from './client';

const hits = async (needle: string) => ((await (await fetch(`${inject('mockUrl')}/_log?contains=${encodeURIComponent(needle)}`)).json()) as { headers: Record<string, string>; path: string }[]);

describe('foods', () => {
  it('merges both databases, drops implausible entries and caches', async () => {
    const user = await member();
    const first = await user.get('/foods/search?q=Cottage+uniq1&lang=en');
    expect(first.body.sources).toEqual(['off', 'usda']);
    expect(first.body.foods.map((f: { id: string }) => f.id)).toEqual(['off-7290102397679', 'off-3333333333333', 'usda-171477']);
    for (const food of first.body.foods) expect(Food.safeParse(food).success).toBe(true);
    expect(first.body.foods[0]).toMatchObject({ name: 'קוטג 5%', brand: 'tnuva dairy', estimated: false, servings: [{ name: '100 g', g: 100 }], per100: { kcal: 97, protein: 10.1, fiber: null } });
    expect(first.body.foods[1].estimated).toBe(true);
    await user.get('/foods/search?q=%20cottage%20%20UNIQ1&lang=en');
    const log = await hits('uniq1');
    expect(log).toHaveLength(2);
    expect(log[0]!.headers['user-agent']).toBe('Meitar/1.0');
    expect(log.map((l) => l.path).join()).not.toContain('fdc-key');
  });

  it('survives one database failing and does not cache that', async () => {
    const user = await member();
    for (let i = 0; i < 2; i++) expect((await user.get('/foods/search?q=brokenoff&lang=en')).body.sources).toEqual(['usda']);
    expect((await user.get('/foods/search?q=brokenoff+שלום')).status).toBe(502);
    expect((await user.get('/foods/search?q=(')).status).toBe(400);
  });

  it('looks up barcodes, digits only', async () => {
    const user = await member();
    expect((await user.get('/foods/barcode/7290000000001')).body.food).toMatchObject({ id: 'off-7290000000001', name: 'Bar', brand: 'Acme', barcode: '7290000000001' });
    expect((await user.get('/foods/barcode/4006381333931')).status).toBe(404);
    await user.get('/foods/barcode/4006381333931');
    expect(await hits('4006381333931')).toHaveLength(1);
    expect((await user.get('/foods/barcode/..%2F..%2Fx')).status).toBe(400);
    expect((await new Client().get('/foods/barcode/7290000000001')).status).toBe(401);
  });
});
