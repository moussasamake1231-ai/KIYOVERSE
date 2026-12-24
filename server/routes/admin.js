/** Administration: user management, game moderation, reports, revenue monitoring, audit log. */
import { Router } from 'express';
import { get, all, run, tx } from '../db.js';
import { requireAdmin } from '../auth.js';
import {
  badRequest,
  forbidden,
  notFound,
  cleanText,
  requireInt,
  publicUser,
  parseJson,
  audit,
  notify,
  route,
  now,
  paginate,
} from '../lib/util.js';
import { adminGrant, platformRevenue, walletView } from '../lib/ledger.js';
import { GAME_SELECT, gameCard, reportView, transactionView } from '../lib/views.js';
import { supabaseStatus } from '../supabase.js';

const router = Router();
router.use(requireAdmin);

function adminUserView(row) {
  return {
    ...publicUser(row),
    email: row.email,
    role: row.role,
    status: row.status,
    statusReason: row.status_reason,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    wallet: walletView(row.id),
    games: get('SELECT COUNT(*) AS n FROM games WHERE owner_id = ?', [row.id]).n,
  };
}

router.get(
  '/overview',
  route((_req, res) => {
    const users = get("SELECT COUNT(*) AS total, SUM(CASE WHEN role IN ('admin','creator') THEN 1 ELSE 0 END) AS creators, SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended FROM users");
    const games = get("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published, SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts, SUM(CASE WHEN status = 'removed' THEN 1 ELSE 0 END) AS removed, SUM(CASE WHEN featured = 1 THEN 1 ELSE 0 END) AS featured FROM games");
    const plays = get('SELECT COUNT(*) AS total, SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today FROM plays_log', [now() - 24 * 60 * 60 * 1000]);
    const openReports = get("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").n;
    const recentAudit = all(
      'SELECT a.*, u.username AS actor_username FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 12',
    ).map((row) => ({
      id: row.id,
      action: row.action,
      target: row.target,
      meta: parseJson(row.meta, {}),
      createdAt: row.created_at,
      actor: row.actor_username || 'system',
    }));
    res.json({
      stats: {
        users: users.total || 0,
        creators: users.creators || 0,
        suspended: users.suspended || 0,
        games: games.total || 0,
        published: games.published || 0,
        drafts: games.drafts || 0,
        removed: games.removed || 0,
        featured: games.featured || 0,
        plays: plays.total || 0,
        playsToday: plays.today || 0,
        openReports,
      },
      revenue: platformRevenue(),
      storage: supabaseStatus(),
      recentAudit,
    });
  }),
);

router.get(
  '/users',
  route((req, res) => {
    const q = cleanText(req.query.q, 60);
    const { limit, offset } = paginate(req.query, { defaultLimit: 50, maxLimit: 100 });
    const rows = q
      ? all('SELECT * FROM users WHERE username LIKE ? OR email LIKE ? OR display_name LIKE ? ORDER BY created_at DESC LIMIT ? OFFSET ?', [`%${q}%`, `%${q}%`, `%${q}%`, limit, offset])
      : all('SELECT * FROM users ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset]);
    res.json({ users: rows.map(adminUserView) });
  }),
);

router.post(
  '/users/:id/status',
  route((req, res) => {
    const target = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!target) throw notFound('User not found.');
    const action = String(req.body?.action || '');
    if (target.id === req.user.id) throw badRequest('You cannot change your own account status or role.');
    if (action === 'suspend') {
      const reason = cleanText(req.body?.reason, 200) || 'Violation of KIYOVERSE community rules';
      tx(() => {
        run("UPDATE users SET status = 'suspended', status_reason = ? WHERE id = ?", [reason, target.id]);
        run('DELETE FROM sessions WHERE user_id = ?', [target.id]);
        notify(target.id, 'account', 'Account suspended', reason);
        audit(req.user.id, 'admin.user.suspend', target.id, { reason });
      });
      res.json({ user: adminUserView(get('SELECT * FROM users WHERE id = ?', [target.id])) });
      return;
    }
    if (action === 'activate') {
      tx(() => {
        run("UPDATE users SET status = 'active', status_reason = '' WHERE id = ?", [target.id]);
        notify(target.id, 'account', 'Account restored', 'Your KIYOVERSE account is active again.');
        audit(req.user.id, 'admin.user.activate', target.id, {});
      });
      res.json({ user: adminUserView(get('SELECT * FROM users WHERE id = ?', [target.id])) });
      return;
    }
    if (action === 'promote' || action === 'demote') {
      const admins = get("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'").n;
      if (target.role === 'admin' && admins <= 1) throw badRequest('The platform must keep at least one active administrator.');
      const nextRole = action === 'promote' ? 'admin' : 'player';
      tx(() => {
        run('UPDATE users SET role = ? WHERE id = ?', [nextRole, target.id]);
        notify(target.id, 'account', action === 'promote' ? 'You are now an administrator' : 'Administrator role removed', '');
        audit(req.user.id, `admin.user.${action}`, target.id, { previousRole: target.role });
      });
      res.json({ user: adminUserView(get('SELECT * FROM users WHERE id = ?', [target.id])) });
      return;
    }
    throw badRequest('Unknown user action.');
  }),
);

router.post(
  '/users/:id/grant',
  route((req, res) => {
    const amount = requireInt(req.body?.amount, 'Amount', { min: 1, max: 10_000_000 });
    const reason = cleanText(req.body?.reason, 160) || 'Administrator grant';
    const result = adminGrant({ actorId: req.user.id, userId: String(req.params.id), amount, reason });
    res.json({ transaction: transactionView(result.transaction), wallet: walletView(String(req.params.id)) });
  }),
);

router.get(
  '/games',
  route((req, res) => {
    const status = String(req.query.status || 'all');
    const q = cleanText(req.query.q, 60);
    const { limit, offset } = paginate(req.query, { defaultLimit: 60, maxLimit: 100 });
    const params = [];
    const where = [];
    if (status !== 'all') {
      where.push('g.status = ?');
      params.push(status);
    }
    if (q) {
      where.push('(g.title LIKE ? OR g.slug LIKE ? OR u.username LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    const rows = all(
      `${GAME_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY g.updated_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    res.json({ games: rows.map((row) => gameCard(row, { includeStatus: true, includeRevenue: true })) });
  }),
);

router.post(
  '/games/:id/moderate',
  route((req, res) => {
    const game = get('SELECT * FROM games WHERE id = ?', [req.params.id]);
    if (!game) throw notFound('Game not found.');
    const action = String(req.body?.action || '');
    const reason = cleanText(req.body?.reason, 240);
    const ts = now();
    if (action === 'remove' || action === 'unpublish') {
      const nextStatus = action === 'remove' ? 'removed' : 'draft';
      const label = action === 'remove' ? 'removed by moderation' : 'unpublished by moderation';
      tx(() => {
        run('UPDATE games SET status = ?, removed_reason = ?, updated_at = ? WHERE id = ?', [nextStatus, reason, ts, game.id]);
        run('UPDATE game_passes SET active = 0 WHERE game_id = ?', [game.id]);
        notify(game.owner_id, 'moderation', `Your game "${game.title}" was ${label}`, reason || 'Contact support if you believe this is a mistake.', `/games/${game.slug}`);
        audit(req.user.id, `admin.game.${action}`, game.id, { reason });
      });
    } else if (action === 'restore') {
      if (!game.current_version_id) throw badRequest('This game has no saved version to restore.');
      if (game.status === 'draft') throw badRequest('This game is already a draft; the creator can publish it.');
      tx(() => {
        run("UPDATE games SET status = 'published', removed_reason = '', updated_at = ?, published_at = COALESCE(published_at, ?) WHERE id = ?", [ts, ts, game.id]);
        run('UPDATE game_passes SET active = 1 WHERE game_id = ?', [game.id]);
        notify(game.owner_id, 'moderation', `Your game "${game.title}" was restored`, reason || 'Your game is published again.', `/games/${game.slug}`);
        audit(req.user.id, 'admin.game.restore', game.id, { reason });
      });
    } else if (action === 'feature' || action === 'unfeature') {
      if (action === 'feature' && game.status !== 'published') throw badRequest('Only published games can be featured.');
      tx(() => {
        run('UPDATE games SET featured = ?, updated_at = ? WHERE id = ?', [action === 'feature' ? 1 : 0, ts, game.id]);
        if (action === 'feature') notify(game.owner_id, 'moderation', `"${game.title}" is now featured`, 'Your game was selected for the KIYOVERSE featured shelf.', `/games/${game.slug}`);
        audit(req.user.id, `admin.game.${action}`, game.id, {});
      });
    } else {
      throw badRequest('Unknown moderation action.');
    }
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    res.json({ game: gameCard(row, { includeStatus: true, includeRevenue: true }) });
  }),
);

router.get(
  '/reports',
  route((req, res) => {
    const status = String(req.query.status || 'open');
    const rows = all(
      `SELECT r.*, u.username AS reporter_username,
        (SELECT g.title FROM games g WHERE r.target_type = 'game' AND g.id = r.target_id) AS game_title,
        (SELECT g.slug FROM games g WHERE r.target_type = 'game' AND g.id = r.target_id) AS game_slug,
        (SELECT u2.username FROM users u2 WHERE r.target_type = 'user' AND u2.id = r.target_id) AS target_username
       FROM reports r LEFT JOIN users u ON u.id = r.reporter_id
       WHERE (? = 'all' OR r.status = ?) ORDER BY r.created_at DESC LIMIT 100`,
      [status, status],
    );
    res.json({
      reports: rows.map((row) =>
        reportView(row, {
          reporter: row.reporter_username || 'deleted',
          targetLabel: row.target_type === 'game' ? row.game_title || 'Deleted game' : row.target_username || 'Deleted user',
          gameSlug: row.game_slug || null,
        }),
      ),
    });
  }),
);

router.post(
  '/reports/:id/resolve',
  route((req, res) => {
    const report = get('SELECT * FROM reports WHERE id = ?', [req.params.id]);
    if (!report) throw notFound('Report not found.');
    if (report.status !== 'open') throw badRequest('This report is already resolved.');
    const action = String(req.body?.action || 'dismiss');
    const note = cleanText(req.body?.note, 240);
    const ts = now();
    tx(() => {
      if (action === 'remove_game' && report.target_type === 'game') {
        const game = get('SELECT * FROM games WHERE id = ?', [report.target_id]);
        if (game) {
          run("UPDATE games SET status = 'removed', removed_reason = ?, updated_at = ? WHERE id = ?", [note || report.reason, ts, game.id]);
          run('UPDATE game_passes SET active = 0 WHERE game_id = ?', [game.id]);
          notify(game.owner_id, 'moderation', `Your game "${game.title}" was removed`, note || report.reason, `/games/${game.slug}`);
        }
      } else if (action === 'suspend_user') {
        const targetId = report.target_type === 'user' ? report.target_id : get('SELECT owner_id FROM games WHERE id = ?', [report.target_id])?.owner_id;
        if (targetId && targetId !== req.user.id) {
          run("UPDATE users SET status = 'suspended', status_reason = ? WHERE id = ?", [note || report.reason, targetId]);
          run('DELETE FROM sessions WHERE user_id = ?', [targetId]);
        }
      } else if (action !== 'dismiss') {
        throw badRequest('Unknown report resolution action.');
      }
      run("UPDATE reports SET status = 'resolved', resolved_by = ?, resolution = ?, resolved_at = ? WHERE id = ?", [req.user.id, `${action}${note ? `: ${note}` : ''}`, ts, report.id]);
      audit(req.user.id, 'admin.report.resolve', report.id, { action, note });
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/transactions',
  route((req, res) => {
    const { limit } = paginate(req.query, { defaultLimit: 100, maxLimit: 300 });
    const rows = all('SELECT * FROM transactions ORDER BY created_at DESC LIMIT ?', [limit]);
    res.json({
      transactions: rows.map((row) => ({
        ...transactionView(row),
        fromUsername: row.from_user_id ? get('SELECT username FROM users WHERE id = ?', [row.from_user_id])?.username || null : null,
        toUsername: row.to_user_id ? get('SELECT username FROM users WHERE id = ?', [row.to_user_id])?.username || null : null,
      })),
    });
  }),
);

router.get(
  '/audit',
  route((req, res) => {
    const { limit } = paginate(req.query, { defaultLimit: 100, maxLimit: 200 });
    const rows = all(
      'SELECT a.*, u.username AS actor_username FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT ?',
      [limit],
    );
    res.json({
      audit: rows.map((row) => ({
        id: row.id,
        actor: row.actor_username || 'system',
        action: row.action,
        target: row.target,
        meta: parseJson(row.meta, {}),
        createdAt: row.created_at,
        ip: undefined,
      })),
    });
  }),
);

export default router;
export { forbidden };
