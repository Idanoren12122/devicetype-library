import { Hono } from 'hono';
import { z } from 'zod';
import { Change, SCHEMAS, SINGLETONS, type EntityType } from '../shared/model';
import { requireUser } from './auth';
import { intVar, type AppEnv, type Ctx } from './env';
import { parseBody } from './util';

const MAX_BODY = 8 * 1024 * 1024;
const MAX_CHANGES = 500;
const MAX_SKEW_MS = 5 * 60_000;
const MAX_RECORD = 64 * 1024;
const MAX_MESSAGE = 256 * 1024;
const PAGE_ROWS = 500;
const PAGE_BYTES = 1_000_000;
/** D1 caps one bound value at 2 MB, so a push is written in parameters of at most ~1 MB. */
const CHUNK_CHARS = 700_000;

const Body = z.object({ cursor: z.number().int().nonnegative(), changes: z.array(z.unknown()).max(MAX_CHANGES) });

type RejectCode = 'invalid' | 'clock_skew' | 'too_large' | 'bad_id' | 'type_mismatch' | 'quota';
/** [id, type, hlc, deleted, data JSON or null, byte length, base] – the row shape json_each unpacks in SQL. */
type Row = [string, EntityType, string, 0 | 1, string | null, number, string | null];
/** `base` in SQL: '' = new on that device (null on the wire), NULL = the client did not say (absent on the wire). */
interface Stored { id: string; type: string; hlc: string; deleted: number; data: string | null; base: string | null; replaced: string | null; seq: number }

const encoder = new TextEncoder();
const byteLength = (s: string) => encoder.encode(s).byteLength;

function check(input: unknown, now: number): { row: Row } | { id: string; code: RejectCode } {
  const parsed = Change.safeParse(input);
  if (!parsed.success) {
    const id = (input as { id?: unknown } | null)?.id;
    return { id: typeof id === 'string' ? id.slice(0, 80) : '', code: 'invalid' };
  }
  const { id, type, hlc, deleted, data } = parsed.data;
  const base = parsed.data.base === undefined ? null : parsed.data.base ?? '';
  if (Number(hlc.slice(0, 13)) > now + MAX_SKEW_MS) return { id, code: 'clock_skew' };
  // A singleton's id is its type, and no other record may squat on that id.
  if (SINGLETONS.includes(type) ? id !== type : (SINGLETONS as readonly string[]).includes(id)) return { id, code: 'bad_id' };
  if (deleted) return { row: [id, type, hlc, 1, null, 0, base] };
  const entity = SCHEMAS[type].safeParse(data);
  if (!entity.success) return { id, code: 'invalid' };
  const json = JSON.stringify(entity.data);
  const bytes = byteLength(json);
  if (bytes > (type === 'message' ? MAX_MESSAGE : MAX_RECORD)) return { id, code: 'too_large' };
  return { row: [id, type, hlc, 0, json, bytes, base] };
}

function chunk(rows: Row[]) {
  const chunks: { offset: number; json: string }[] = [];
  let current: string[] = [];
  let size = 0;
  rows.forEach((row, i) => {
    const json = JSON.stringify(row);
    if (current.length && size + json.length > CHUNK_CHARS) {
      chunks.push({ offset: i - current.length, json: `[${current.join(',')}]` });
      current = [];
      size = 0;
    }
    current.push(json);
    size += json.length;
  });
  if (current.length) chunks.push({ offset: rows.length - current.length, json: `[${current.join(',')}]` });
  return chunks;
}

const CHANGE_COLUMNS = 'id, type, hlc, deleted, data, base, seq';
/** Stored data is already JSON; splicing it in avoids parsing and re-serialising every record. */
const toChange = (r: Omit<Stored, 'seq' | 'replaced'>) =>
  `{"id":${JSON.stringify(r.id)},"type":"${r.type}","hlc":"${r.hlc}","deleted":${r.deleted ? 'true' : 'false'},${r.base === null ? '' : `"base":${JSON.stringify(r.base || null)},`}"data":${r.data ?? 'null'}}`;
/** `replaced` has everything of a Change but the id and type, which are those of the record. */
const toConflict = (id: string, type: string, replaced: string) => `{"id":${JSON.stringify(id)},"type":"${type}",${replaced.slice(1)}`;

/**
 * What an accepted write overwrote without its author having seen it: {hlc, deleted, base?, data} or NULL.
 * It is stored with the record, so that a repeated push whose reply was lost still learns about it.
 * A version from the same device is no conflict – that device made it – but may itself carry an unreported one.
 */
const REPLACED = `CASE
  WHEN excluded.base IS NULL OR excluded.base = records.hlc THEN NULL
  WHEN substr(excluded.hlc, -8) = substr(records.hlc, -8) THEN records.replaced
  WHEN excluded.deleted = records.deleted AND excluded.data IS records.data THEN NULL
  ELSE '{"hlc":"' || records.hlc || '","deleted":' || CASE records.deleted WHEN 1 THEN 'true' ELSE 'false' END
    || CASE WHEN records.base IS NULL THEN '' ELSE ',"base":' || json_quote(NULLIF(records.base, '')) END
    || ',"data":' || COALESCE(records.data, 'null') || '}'
END`;

export const sync = new Hono<AppEnv>().post('/', requireUser, async (c) => {
  const { cursor, changes } = await parseBody(c, Body, MAX_BODY);
  const { DB } = c.env;
  const user = c.get('user');
  const now = Date.now();

  const rejected: { id: string; code: RejectCode }[] = [];
  const rows: Row[] = [];
  let room = intVar(c.env.MAX_USER_BYTES, 40 * 1024 * 1024) - user.bytes;
  for (const change of changes) {
    const result = check(change, now);
    if (!('row' in result)) {
      rejected.push(result);
    } else if (result.row[5] > room) {
      rejected.push({ id: result.row[0], code: 'quota' });
    } else {
      room -= result.row[5];
      rows.push(result.row);
    }
  }

  // One D1 batch = one transaction, and D1 runs transactions one at a time. The sequence numbers are
  // reserved and used inside it, so a reader can never see n+1 before n.
  const chunks = chunk(rows);
  const ids = JSON.stringify(rows.map((r) => r[0]));
  const sizeOfTouched = 'COALESCE((SELECT SUM(bytes) FROM records WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))), 0)';
  const statements: D1PreparedStatement[] = [];
  if (rows.length) {
    statements.push(DB.prepare(`UPDATE users SET bytes = bytes - ${sizeOfTouched} WHERE id = ?1`).bind(user.id, ids));
    for (const { offset, json } of chunks) {
      statements.push(
        DB.prepare(
          `INSERT INTO records (user_id, id, type, hlc, deleted, data, bytes, base, seq)
           SELECT ?1, j.value ->> 0, j.value ->> 1, j.value ->> 2, j.value ->> 3, j.value ->> 4, j.value ->> 5, j.value ->> 6,
                  (SELECT seq FROM users WHERE id = ?1) + ?3 + j.key + 1
           FROM json_each(?2) j WHERE true
           ON CONFLICT (user_id, id) DO UPDATE SET
             hlc = excluded.hlc, deleted = excluded.deleted, data = excluded.data, bytes = excluded.bytes, seq = excluded.seq,
             base = excluded.base, replaced = ${REPLACED}
           WHERE excluded.hlc > records.hlc AND excluded.type = records.type
           RETURNING id, type, replaced`,
        ).bind(user.id, json, offset),
      );
    }
    statements.push(DB.prepare(`UPDATE users SET seq = seq + ?3, bytes = bytes + ${sizeOfTouched} WHERE id = ?1`).bind(user.id, ids, rows.length));
  }
  statements.push(
    DB.prepare('SELECT seq FROM users WHERE id = ?1').bind(user.id),
    // Everything after the cursor except what this very request wrote (the last ?3 sequence numbers).
    // A cursor from the future means the server was restored from a backup: start over.
    DB.prepare(
      `WITH me AS (SELECT seq FROM users WHERE id = ?1),
       page AS (
         SELECT ${CHANGE_COLUMNS}, bytes FROM records
         WHERE user_id = ?1 AND seq > (SELECT CASE WHEN ?2 > seq THEN 0 ELSE ?2 END FROM me) AND seq <= (SELECT seq FROM me) - ?3
         ORDER BY seq LIMIT ${PAGE_ROWS + 1}
       ),
       sized AS (
         SELECT *, ROW_NUMBER() OVER w AS n, SUM(bytes) OVER w - bytes AS before, COUNT(*) OVER () AS available
         FROM page WINDOW w AS (ORDER BY seq ROWS UNBOUNDED PRECEDING)
       )
       SELECT ${CHANGE_COLUMNS}, available FROM sized WHERE n <= ${PAGE_ROWS} AND before < ${PAGE_BYTES} ORDER BY seq`,
    ).bind(user.id, cursor, rows.length),
  );
  const results = await DB.batch(statements);

  const pulled = results.at(-1)!.results as (Stored & { available: number })[];
  const seq = (results.at(-2)!.results[0] as { seq: number }).seq;
  const more = pulled.length > 0 && pulled[0]!.available > pulled.length;
  const out = pulled.map(toChange);

  // Anything the upsert skipped lost to a newer version, repeats a stored one, or changes the type.
  const accepted = chunks.flatMap((_, i) => results[1 + i]!.results as Pick<Stored, 'id' | 'type' | 'replaced'>[]);
  const written = new Set(accepted.map((r) => r.id));
  const conflicts = new Set(accepted.flatMap((r) => (r.replaced ? [toConflict(r.id, r.type, r.replaced)] : [])));
  const skipped = rows.filter((r) => !written.has(r[0]));
  if (skipped.length) await settleSkipped(c, user.id, skipped, new Set(pulled.map((r) => r.id)), out, rejected, conflicts);

  const body = `{"cursor":${more ? pulled.at(-1)!.seq : seq},"changes":[${out.join(',')}],"more":${more},"conflicts":[${[...conflicts].join(',')}],"rejected":${JSON.stringify(rejected)}}`;
  return c.body(body, 200, { 'Content-Type': 'application/json' });
});

/** Tells the client why a write was a no-op: it gets the winning version, a rejection, or on a repeated push the conflicts again. */
async function settleSkipped(c: Ctx, userId: string, skipped: Row[], alreadySent: Set<string>, out: string[], rejected: { id: string; code: RejectCode }[], conflicts: Set<string>) {
  const { results } = await c.env.DB.prepare(`SELECT ${CHANGE_COLUMNS}, replaced FROM records WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))`)
    .bind(userId, JSON.stringify(skipped.map((r) => r[0]))).all<Stored>();
  const stored = new Map(results.map((r) => [r.id, r]));
  for (const [id, type, hlc] of skipped) {
    const winner = stored.get(id);
    if (!winner) continue;
    if (winner.type !== type) rejected.push({ id, code: 'type_mismatch' });
    else if (winner.hlc === hlc) {
      if (winner.replaced) conflicts.add(toConflict(id, winner.type, winner.replaced));
    } else if (winner.hlc > hlc && !alreadySent.has(id)) {
      alreadySent.add(id);
      out.push(toChange(winner));
    }
  }
}
