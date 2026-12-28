// Checks a running address right after publishing. Reads only, creates no account:  node scripts/smoke.mjs https://…
const base = process.argv[2]?.replace(/\/$/, ''); if (!base) { console.error('usage: node scripts/smoke.mjs https://address'); process.exit(2); }
let failed = false; const say = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`); if (!ok) failed = true; };
const get = (path, init) => fetch(base + path, init);

const page = await get('/'); const html = await page.text();
say(page.ok && html.includes('<div id="root"'), 'the app opens');
say(/default-src 'self'/.test(page.headers.get('content-security-policy') ?? ''), 'its security headers are there');
for (const f of ['/manifest.webmanifest', '/sw.js']) say((await get(f)).ok, `${f} is served`);
const deep = await get('/nutrition'); say(deep.ok && (await deep.text()).includes('<div id="root"'), 'an inner address opens directly');
const health = await get('/api/health'); const h = await health.json().catch(() => ({}));
say(health.ok && h.ok === true, 'the server is configured'); if (h.features) console.log(`note  version ${h.version}, on: ${Object.entries(h.features).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none of ai, usda, push'}`);
say((await get('/api/catalog')).ok, 'the database answers');
for (const p of ['/api/account/export', '/api/admin/users']) say((await get(p)).status === 401, `${p} is closed to visitors`);
say((await get('/api/auth/login', { method: 'POST', body: '{}', headers: { Origin: 'https://example.com' } })).status === 403, 'another site cannot post');
if (base.startsWith('https:')) say(!!page.headers.get('strict-transport-security'), 'HTTPS is enforced');
process.exit(failed ? 1 : 0);
