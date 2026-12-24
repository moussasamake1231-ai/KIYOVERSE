/** Authentication routes: register, login, logout, session info, password change. */
import { Router } from 'express';
import { get, run } from '../db.js';
import {
  createSession,
  destroySession,
  hashPassword,
  verifyPassword,
  requireAuth,
  loginThrottle,
  registerThrottle,
} from '../auth.js';
import {
  badRequest,
  forbidden,
  requireText,
  requireInt,
  selfUser,
  publicUser,
  USERNAME_RE,
  EMAIL_RE,
  id,
  now,
  audit,
  notify,
  route,
  rateLimit,
} from '../lib/util.js';
import { ensureWallet, grantSignupBonus, walletView } from '../lib/ledger.js';
import { supabaseStatus, mirrorUser } from '../supabase.js';

const router = Router();

const RESERVED = new Set(['admin', 'administrator', 'kiyoverse', 'kiyo', 'system', 'support', 'root', 'staff', 'official']);

router.post(
  '/register',
  route((req, res) => {
    registerThrottle(req);
    const username = String(req.body?.username || '').trim();
    const email = String(req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    if (!USERNAME_RE.test(username)) {
      throw badRequest('Username must be 3–20 characters: letters, numbers or underscore.');
    }
    if (RESERVED.has(username.toLowerCase())) throw badRequest('That username is reserved by the platform.');
    if (!EMAIL_RE.test(email)) throw badRequest('Enter a valid email address.');
    if (password.length < 8 || password.length > 200) throw badRequest('Password must be at least 8 characters.');

    const existing = get('SELECT id FROM users WHERE username = ? OR email = ?', [username, email]);
    if (existing) throw badRequest('That username or email is already registered.', 'already_exists');

    const adminEmails = String(process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const userCount = get('SELECT COUNT(*) AS n FROM users').n;
    const role = userCount === 0 || adminEmails.includes(email.toLowerCase()) ? 'admin' : 'player';

    const userId = id();
    const ts = now();
    run(
      'INSERT INTO users (id, username, email, password_hash, role, display_name, bio, avatar, accent, status, created_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [userId, username, email, hashPassword(password), role, username, '', '🙂', '#6d5cff', 'active', ts, ts],
    );
    grantSignupBonus(userId);
    createSession(req, res, userId);
    const row = get('SELECT * FROM users WHERE id = ?', [userId]);
    audit(userId, 'auth.register', userId, { role });
    notify(userId, 'system', 'Welcome to KIYOVERSE', 'You received 250 KIYO Credits as a welcome bonus. Explore games or open Kiyo Studio.', '/studio');
    mirrorUser(row).catch(() => {});
    res.status(201).json({ user: selfUser(row), wallet: walletView(userId), adminBootstrapped: userCount === 0, storage: supabaseStatus() });
  }),
);

router.post(
  '/login',
  route((req, res) => {
    const identifier = String(req.body?.username || req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    if (!identifier || !password) throw badRequest('Enter your username and password.');
    loginThrottle(req, identifier);
    const row = get('SELECT * FROM users WHERE username = ? OR email = ?', [identifier, identifier]);
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw badRequest('Invalid username or password.', 'invalid_credentials');
    }
    if (row.status !== 'active') throw forbidden('This account is suspended. Contact platform support.', 'account_suspended');
    run('UPDATE users SET last_seen_at = ? WHERE id = ?', [now(), row.id]);
    createSession(req, res, row.id);
    ensureWallet(row.id);
    audit(row.id, 'auth.login', row.id);
    res.json({ user: selfUser(row), wallet: walletView(row.id), storage: supabaseStatus() });
  }),
);

router.post(
  '/logout',
  route((req, res) => {
    if (req.user) audit(req.user.id, 'auth.logout', req.user.id);
    destroySession(req, res);
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  route((req, res) => {
    if (!req.user) return res.json({ user: null, wallet: null, storage: supabaseStatus() });
    run('UPDATE users SET last_seen_at = ? WHERE id = ?', [now(), req.user.id]);
    ensureWallet(req.user.id);
    res.json({ user: selfUser(req.user), wallet: walletView(req.user.id), storage: supabaseStatus() });
  }),
);

router.post(
  '/password',
  requireAuth,
  route((req, res) => {
    rateLimit(`password:${req.user.id}`, 8, 15 * 60 * 1000);
    const current = String(req.body?.currentPassword || '');
    const next = String(req.body?.newPassword || '');
    if (!verifyPassword(current, req.user.password_hash)) throw badRequest('Current password is incorrect.');
    if (next.length < 8 || next.length > 200) throw badRequest('New password must be at least 8 characters.');
    run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(next), req.user.id]);
    // Invalidate every other session after a password change.
    run('DELETE FROM sessions WHERE user_id = ? AND id != ?', [req.user.id, req.sessionId]);
    audit(req.user.id, 'auth.password', req.user.id);
    res.json({ ok: true });
  }),
);

export default router;
export { publicUser, requireInt, requireText };
