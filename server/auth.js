/** Authentication: scrypt password hashing, server-side opaque sessions, role guards. */
import crypto from 'node:crypto';
import { get, run } from './db.js';
import { fail, forbidden, id, now, sha256, rateLimit, HttpError } from './lib/util.js';

export const SESSION_COOKIE = 'kiyo_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 48 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, saltHex, hashHex] = stored.split('$');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return crypto.timingSafeEqual(actual, expected);
}

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSecureRequest(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

export function createSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const createdAt = now();
  const expiresAt = createdAt + SESSION_TTL_MS;
  run('INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, user_agent) VALUES (?,?,?,?,?,?)', [
    id(),
    userId,
    sha256(token),
    createdAt,
    expiresAt,
    String(req.headers['user-agent'] || '').slice(0, 200),
  ]);
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
  return token;
}

export function destroySession(req, res) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isSecureRequest(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

/** Attaches req.user / req.sessionId when a valid session cookie is present. */
export function attachUser(req, _res, next) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return next();
  const session = get('SELECT * FROM sessions WHERE token_hash = ?', [sha256(token)]);
  if (!session) return next();
  if (session.expires_at < now()) {
    run('DELETE FROM sessions WHERE id = ?', [session.id]);
    return next();
  }
  const user = get('SELECT * FROM users WHERE id = ?', [session.user_id]);
  if (!user) return next();
  req.user = user;
  req.sessionId = session.id;
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(fail(401, 'Sign in to continue.', 'unauthenticated'));
  if (req.user.status !== 'active') {
    return next(forbidden('This account is suspended. Contact platform support.', 'account_suspended'));
  }
  return next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(fail(401, 'Sign in to continue.', 'unauthenticated'));
  if (req.user.status !== 'active') return next(forbidden('This account is suspended.', 'account_suspended'));
  if (req.user.role !== 'admin') return next(forbidden('Administrator permissions are required.', 'admin_required'));
  return next();
}

/** Any active member can create games; the account is upgraded to the creator role once. */
export function upgradeToCreator(user) {
  if (user.role === 'player') {
    run("UPDATE users SET role = 'creator' WHERE id = ?", [user.id]);
    user.role = 'creator';
  }
  return user;
}

export function loginThrottle(req, username) {
  rateLimit(`login:${req.ip}:${String(username || '').toLowerCase()}`, 8, 10 * 60 * 1000);
}

export function registerThrottle(req) {
  rateLimit(`register:${req.ip}`, 12, 60 * 60 * 1000);
}

export { HttpError };
