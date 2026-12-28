import { Hono } from 'hono';
import type { Catalog } from '../shared/model';
import type { AppEnv, Env } from './env';

/** Live until an administrator publishes the first version. */
export const DEFAULT_CATALOG: Catalog = {
  version: 1, minClient: null, announcement: null, registration: 'invite', principles: {}, exercises: {}, templates: [],
};

export async function currentCatalog(env: Env): Promise<Catalog> {
  const row = await env.DB.prepare('SELECT data FROM catalog ORDER BY version DESC LIMIT 1').first<{ data: string }>();
  return row ? (JSON.parse(row.data) as Catalog) : DEFAULT_CATALOG;
}

export const catalog = new Hono<AppEnv>().get('/', async (c) => {
  const row = await c.env.DB.prepare('SELECT version, data FROM catalog ORDER BY version DESC LIMIT 1').first<{ version: number; data: string }>();
  const etag = `"catalog-${row?.version ?? DEFAULT_CATALOG.version}"`;
  const headers = { ETag: etag, 'Cache-Control': 'no-cache' };
  if (c.req.header('if-none-match')?.includes(etag)) return c.body(null, 304, headers);
  return c.body(row?.data ?? JSON.stringify(DEFAULT_CATALOG), 200, { ...headers, 'Content-Type': 'application/json' });
});
