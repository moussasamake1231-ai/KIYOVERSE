/**
 * KIYOVERSE persistence layer.
 *
 * Local durable store: SQLite compiled to WebAssembly (sql.js) so the platform
 * runs with zero native modules on any supported Node runtime (20.19+ / 22 / 24 / 26).
 * The database file is exported atomically (tmp + rename) after every mutation batch.
 *
 * When Supabase credentials are configured (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
 * the same relational schema is mirrored to Supabase by server/supabase.js.
 * See docs/ARCHITECTURE.md for the exact contract and verification status.
 */
import initSqlJs from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const WASM_DIR = path.join(root, 'node_modules', 'sql.js', 'dist');
const DEFAULT_DB = path.join(root, 'data', 'kiyoverse.sqlite');

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT COLLATE NOCASE NOT NULL UNIQUE,
  email TEXT COLLATE NOCASE NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player',
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '🙂',
  accent TEXT NOT NULL DEFAULT '#6d5cff',
  status TEXT NOT NULL DEFAULT 'active',
  status_reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Adventure',
  tags TEXT NOT NULL DEFAULT '[]',
  cover TEXT NOT NULL DEFAULT '{}',
  engine TEXT NOT NULL DEFAULT 'kiyo-2d',
  multiplayer INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  featured INTEGER NOT NULL DEFAULT 0,
  editor_layout TEXT NOT NULL DEFAULT '{}',
  plays INTEGER NOT NULL DEFAULT 0,
  current_version_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER,
  removed_reason TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_games_owner ON games(owner_id);
CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);

CREATE TABLE IF NOT EXISTS game_versions (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  package TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  restored_from INTEGER
);
CREATE INDEX IF NOT EXISTS idx_versions_game ON game_versions(game_id, version);
CREATE UNIQUE INDEX IF NOT EXISTS idx_versions_game_version ON game_versions(game_id, version);

CREATE TABLE IF NOT EXISTS likes (
  user_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_id)
);

CREATE TABLE IF NOT EXISTS scores (
  game_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, user_id)
);

CREATE TABLE IF NOT EXISTS plays_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL,
  user_id TEXT,
  version_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plays_game ON plays_log(game_id, created_at);

CREATE TABLE IF NOT EXISTS friends (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL,
  addressee_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  responded_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_friends_pair ON friends(requester_id, addressee_id);
CREATE INDEX IF NOT EXISTS idx_friends_addressee ON friends(addressee_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, recipient_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

CREATE TABLE IF NOT EXISTS wallets (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  lifetime_earned INTEGER NOT NULL DEFAULT 0,
  lifetime_spent INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  from_user_id TEXT,
  to_user_id TEXT,
  amount INTEGER NOT NULL,
  fee INTEGER NOT NULL DEFAULT 0,
  memo TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  idempotency_key TEXT UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_from ON transactions(from_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tx_to ON transactions(to_user_id, created_at);

CREATE TABLE IF NOT EXISTS game_passes (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  perk TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_passes_game ON game_passes(game_id);

CREATE TABLE IF NOT EXISTS pass_purchases (
  id TEXT PRIMARY KEY,
  pass_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  price INTEGER NOT NULL,
  creator_share INTEGER NOT NULL,
  platform_share INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (pass_id, user_id)
);

CREATE TABLE IF NOT EXISTS daily_claims (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  amount INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  resolved_by TEXT,
  resolution TEXT NOT NULL DEFAULT '',
  resolved_at INTEGER
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

CREATE TABLE IF NOT EXISTS supabase_sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  local_id TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`;

/** Applies additive migrations so older database files keep working. */
function migrate() {
  const gameCols = db.exec('PRAGMA table_info(games)');
  const names = new Set((gameCols[0]?.values || []).map((row) => row[1]));
  if (!names.has('editor_layout')) {
    db.run("ALTER TABLE games ADD COLUMN editor_layout TEXT NOT NULL DEFAULT '{}'");
  }
  if (!names.has('featured')) {
    db.run('ALTER TABLE games ADD COLUMN featured INTEGER NOT NULL DEFAULT 0');
  }
}

let db = null;
let dbFile = null;
let flushTimer = null;
let txDepth = 0;
let pendingFlush = false;

export async function initDb(file = process.env.DB_PATH || DEFAULT_DB) {
  const SQL = await initSqlJs({ locateFile: (f) => path.join(WASM_DIR, f) });
  dbFile = file;
  let bytes = null;
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file)) bytes = fs.readFileSync(file);
  }
  db = bytes ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database();
  db.run('PRAGMA foreign_keys = OFF;');
  db.exec(SCHEMA);
  migrate();
  return db;
}

export function all(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(sql, params = []) {
  return all(sql, params)[0];
}

export function run(sql, params = []) {
  db.run(sql, params);
  const changes = db.getRowsModified();
  scheduleFlush();
  return { changes };
}

/** Runs fn inside a single SQLite transaction. Rolls back on throw. */
export function tx(fn) {
  if (txDepth > 0) {
    txDepth += 1;
    try {
      return fn();
    } finally {
      txDepth -= 1;
    }
  }
  db.run('BEGIN IMMEDIATE');
  txDepth = 1;
  try {
    const result = fn();
    db.run('COMMIT');
    txDepth = 0;
    scheduleFlush();
    return result;
  } catch (err) {
    txDepth = 0;
    try {
      db.run('ROLLBACK');
    } catch {
      /* ignore rollback failure */
    }
    throw err;
  }
}

export function scheduleFlush() {
  if (dbFile === ':memory:') return;
  pendingFlush = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushNow();
  }, 120);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

/** Writes the SQLite image to disk atomically. */
export function flushNow() {
  if (!db || dbFile === ':memory:') return;
  const tmp = `${dbFile}.tmp`;
  try {
    fs.writeFileSync(tmp, Buffer.from(db.export()));
    fs.renameSync(tmp, dbFile);
    pendingFlush = false;
  } catch (err) {
    console.error('[db] flush failed:', err.message);
  }
}

export function hasPendingFlush() {
  return pendingFlush;
}

export function closeDb() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  flushNow();
  if (db) db.close();
  db = null;
}
