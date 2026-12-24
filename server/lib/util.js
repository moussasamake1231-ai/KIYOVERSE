/** Shared server helpers: errors, validation, rate limiting, audit trail. */
import crypto from 'node:crypto';
import { run, all, get } from '../db.js';

export class HttpError extends Error {
  constructor(status, message, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const fail = (status, message, code) => new HttpError(status, message, code);
export const badRequest = (message, code = 'bad_request') => new HttpError(400, message, code);
export const forbidden = (message = 'You do not have access to this action.', code = 'forbidden') =>
  new HttpError(403, message, code);
export const notFound = (message = 'Not found.', code = 'not_found') => new HttpError(404, message, code);

export const id = () => crypto.randomUUID();
export const now = () => Date.now();

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/** Strips control characters, normalizes whitespace and bounds length. */
export function cleanText(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max);
}

export function requireText(value, name, { min = 1, max = 200 } = {}) {
  const text = cleanText(value, max + 50);
  if (text.length < min) throw badRequest(`${name} must be at least ${min} characters.`);
  if (text.length > max) throw badRequest(`${name} must be at most ${max} characters.`);
  return text;
}

export function optionalText(value, name, { max = 500 } = {}) {
  if (value == null || value === '') return '';
  return requireText(value, name, { min: 0, max });
}

export function requireInt(value, name, { min = 0, max = 1_000_000 } = {}) {
  const num = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(num) || !Number.isInteger(num)) throw badRequest(`${name} must be a whole number.`);
  if (num < min || num > max) throw badRequest(`${name} must be between ${min} and ${max}.`);
  return num;
}

export function boolFlag(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

export function slugify(input, fallback = 'game') {
  const base = String(input || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || fallback;
}

export function uniqueSlug(base) {
  let slug = base;
  let n = 1;
  while (get('SELECT id FROM games WHERE slug = ?', [slug])) {
    n += 1;
    slug = `${base}-${n}`;
  }
  return slug;
}

export const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-zA-Z]{2,24}$/;

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    bio: row.bio || '',
    avatar: row.avatar || '🙂',
    accent: row.accent || '#6d5cff',
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
  };
}

/** Self view adds private fields. */
export function selfUser(row) {
  if (!row) return null;
  return { ...publicUser(row), email: row.email, statusReason: row.status_reason || '' };
}

/** Simple fixed-window in-memory rate limiter (per process). */
const buckets = new Map();
export function rateLimit(key, limit, windowMs) {
  const ts = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || ts >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: ts + windowMs });
    if (buckets.size > 5000) pruneBuckets(ts);
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    const retry = Math.max(1, Math.ceil((bucket.resetAt - ts) / 1000));
    throw new HttpError(429, `Too many requests. Try again in ${retry}s.`, 'rate_limited');
  }
}

function pruneBuckets(ts) {
  for (const [key, bucket] of buckets) if (ts >= bucket.resetAt) buckets.delete(key);
}

export function audit(actorId, action, target = '', meta = {}) {
  run('INSERT INTO audit_log (id, actor_id, action, target, meta, created_at) VALUES (?,?,?,?,?,?)', [
    id(),
    actorId || null,
    action,
    target,
    JSON.stringify(meta),
    now(),
  ]);
}

export function notify(userId, type, title, body = '', link = '') {
  run('INSERT INTO notifications (id, user_id, type, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)', [
    id(),
    userId,
    type,
    title,
    body,
    link,
    now(),
  ]);
}

/** Express async handler wrapper. */
export function route(handler) {
  return (req, res, next) => {
    try {
      const out = handler(req, res, next);
      if (out && typeof out.then === 'function') out.catch(next);
    } catch (err) {
      next(err);
    }
  };
}

export function paginate(query, { defaultLimit = 24, maxLimit = 60 } = {}) {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), maxLimit);
  const offset = Math.max(parseInt(query.offset, 10) || 0, 0);
  return { limit, offset };
}

export function tableExists(name) {
  return Boolean(get("SELECT name FROM sqlite_master WHERE type='table' AND name = ?", [name]));
}

export { all, get, run };
