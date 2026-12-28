-- Accounts. `key_hash` = HMAC-SHA256(PEPPER, salt || key); the raw password never reaches the server.
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  salt          TEXT NOT NULL,
  key_hash      TEXT NOT NULL,
  recovery_salt TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  disabled      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  seen_at       INTEGER NOT NULL,            -- refreshed at most once a day
  seq           INTEGER NOT NULL DEFAULT 0,  -- last sync sequence handed out
  bytes         INTEGER NOT NULL DEFAULT 0   -- total size of records.data
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,               -- SHA-256 of the cookie value
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expiry ON sessions (expires_at);

-- The synced vault. The key starts with user_id, so equal ids in two accounts are unrelated rows.
-- WITHOUT ROWID keeps a write at two billed rows (table + seq index) instead of three.
CREATE TABLE records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id      TEXT NOT NULL,
  type    TEXT NOT NULL,
  hlc     TEXT NOT NULL,
  deleted INTEGER NOT NULL,
  data    TEXT,                              -- JSON validated against SCHEMAS[type]; NULL for tombstones
  bytes   INTEGER NOT NULL,
  seq     INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX records_seq ON records (user_id, seq);

CREATE TABLE invites (
  code       TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  uses       INTEGER NOT NULL DEFAULT 0,
  max_uses   INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX invites_user ON invites (user_id);

CREATE TABLE shares (
  code       TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data       TEXT NOT NULL,                  -- SharedProgram, notes blanked
  created_at INTEGER NOT NULL
);
CREATE INDEX shares_user ON shares (user_id);

-- Published catalog versions; the highest one is live.
CREATE TABLE catalog (
  version    INTEGER PRIMARY KEY,
  data       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- One browser endpoint belongs to whoever registered it last. No keys: pushes have no payload.
CREATE TABLE push_subscriptions (
  endpoint   TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX push_user ON push_subscriptions (user_id);

-- `turns` is the daily quota; `calls` also counts tool-result continuations.
CREATE TABLE ai_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,                     -- UTC YYYY-MM-DD
  turns   INTEGER NOT NULL,
  calls   INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
) WITHOUT ROWID;

CREATE TABLE rate_limits (
  k        TEXT PRIMARY KEY,                 -- bucket name + keyed hash, never a raw IP or username
  n        INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE foods_cache (
  k          TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Scrubbed client crashes, grouped. No user reference on purpose.
CREATE TABLE client_errors (
  id       TEXT PRIMARY KEY,                 -- hash of the scrubbed fields
  name     TEXT NOT NULL,
  message  TEXT NOT NULL,
  version  TEXT NOT NULL,
  place    TEXT NOT NULL,
  n        INTEGER NOT NULL,
  first_at INTEGER NOT NULL,
  last_at  INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE audit (
  id        INTEGER PRIMARY KEY,
  at        INTEGER NOT NULL,
  admin_id  TEXT,                            -- NULL once that account is deleted
  action    TEXT NOT NULL,
  target_id TEXT,
  detail    TEXT NOT NULL DEFAULT ''
);
