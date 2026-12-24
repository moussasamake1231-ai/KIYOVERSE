/**
 * Supabase integration boundary.
 *
 * The platform's durable schema lives in supabase/schema.sql. When
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are configured (AppJet Settings →
 * Environment variables, or Settings → Connect Supabase), this module mirrors
 * identities, games and ledger entries into Supabase through its PostgREST API
 * as the migration path toward hosted Postgres persistence.
 *
 * IMPORTANT: mirroring is outbound-only and best-effort. While Supabase
 * credentials are absent, KIYOVERSE runs on its local SQLite (sql.js) store.
 * Nothing here should be described as an active hosted database until the
 * credentials exist and the mirror has been observed succeeding.
 */
import { run } from './db.js';

let lastSuccessAt = 0;
let lastError = '';
let mirroredCount = 0;

function config() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '');
  return { url, key, configured: Boolean(url && key) };
}

export function supabaseConfigured() {
  return config().configured;
}

export function supabaseStatus() {
  const { configured } = config();
  return {
    configured,
    connected: configured && Boolean(lastSuccessAt),
    mode: configured ? (lastSuccessAt ? 'mirroring' : 'mirroring-unconfirmed') : 'local-sqlite',
    mirroredCount,
    lastSuccessAt: lastSuccessAt || null,
    lastError: lastError || null,
  };
}

async function upsert(table, row, onConflict) {
  const { url, key, configured } = config();
  if (!configured) return { mirrored: false, reason: 'not_configured' };
  try {
    const response = await fetch(`${url}/rest/v1/${table}?on_conflict=${onConflict}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      lastError = `HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`;
      return { mirrored: false, reason: lastError };
    }
    lastSuccessAt = Date.now();
    lastError = '';
    mirroredCount += 1;
    return { mirrored: true };
  } catch (err) {
    lastError = String(err?.message || err).slice(0, 200);
    return { mirrored: false, reason: lastError };
  }
}

function safeFire(promise) {
  promise.catch(() => {});
}

/** Mirrors a local user record to Supabase auth_mirror/users (best effort). */
export function mirrorUser(row, { passwordHash = '' } = {}) {
  if (!supabaseConfigured() || !row) return;
  const payload = {
    id: row.id,
    username: row.username,
    email: row.email,
    display_name: row.display_name,
    bio: row.bio || '',
    avatar: row.avatar || '',
    accent: row.accent || '',
    role: row.role,
    status: row.status,
    password_hash: passwordHash,
    created_at: new Date(row.created_at || Date.now()).toISOString(),
    updated_at: new Date().toISOString(),
  };
  safeFire(upsert('kiyo_users', payload, 'id').then((result) => {
    if (result.mirrored) syncRecord('user', row.id, result.mirrored);
  }));
}

/** Mirrors a published game snapshot to Supabase (best effort). */
export function mirrorGame(row) {
  if (!supabaseConfigured() || !row) return;
  const payload = {
    id: row.id,
    slug: row.slug,
    owner_id: row.owner_id,
    title: row.title,
    description: row.description,
    category: row.category,
    tags: row.tags,
    cover: row.cover,
    engine: row.engine,
    multiplayer: Boolean(row.multiplayer),
    status: row.status,
    plays: row.plays,
    published_at: row.published_at ? new Date(row.published_at).toISOString() : null,
    updated_at: new Date().toISOString(),
  };
  safeFire(upsert('kiyo_games', payload, 'id'));
}

/** Mirrors a ledger transaction to Supabase (best effort). */
export function mirrorTransaction(row) {
  if (!supabaseConfigured() || !row) return;
  const payload = {
    id: row.id,
    kind: row.kind,
    from_user_id: row.from_user_id,
    to_user_id: row.to_user_id,
    amount: row.amount,
    fee: row.fee,
    memo: row.memo,
    created_at: new Date(row.created_at || Date.now()).toISOString(),
  };
  safeFire(upsert('kiyo_transactions', payload, 'id'));
}

function syncRecord(kind, localId, mirrored) {
  run('INSERT INTO supabase_sync_log (kind, local_id, result, created_at) VALUES (?,?,?,?)', [kind, localId, mirrored ? 'mirrored' : 'failed', Date.now()]);
}
