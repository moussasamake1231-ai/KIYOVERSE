/** Player profiles and account settings. */
import { Router } from 'express';
import { get, all, run } from '../db.js';
import { requireAuth } from '../auth.js';
import { badRequest, notFound, publicUser, selfUser, requireText, cleanText, route, now, audit } from '../lib/util.js';
import { GAME_SELECT, gameCard } from '../lib/views.js';
import { relationBetween, friendIds } from '../lib/friends.js';

const router = Router();
const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

router.get(
  '/search',
  route((req, res) => {
    const q = cleanText(req.query.q, 40);
    const rows = q
      ? all('SELECT * FROM users WHERE status = ? AND (username LIKE ? OR display_name LIKE ?) ORDER BY last_seen_at DESC LIMIT 20', [
          'active',
          `%${q}%`,
          `%${q}%`,
        ])
      : all('SELECT * FROM users WHERE status = ? ORDER BY last_seen_at DESC LIMIT 20', ['active']);
    res.json({ users: rows.map(publicUser) });
  }),
);

router.patch(
  '/me',
  requireAuth,
  route((req, res) => {
    const next = { ...req.user };
    if (req.body?.displayName !== undefined) {
      next.display_name = requireText(req.body.displayName, 'Display name', { min: 2, max: 32 });
    }
    if (req.body?.bio !== undefined) {
      next.bio = cleanText(req.body.bio, 280);
    }
    if (req.body?.avatar !== undefined) {
      const avatar = String(req.body.avatar || '').trim();
      const glyphs = [...avatar];
      if (glyphs.length === 0 || glyphs.length > 2) throw badRequest('Avatar must be one or two emoji characters.');
      next.avatar = avatar;
    }
    if (req.body?.accent !== undefined) {
      if (!HEX_RE.test(String(req.body.accent))) throw badRequest('Accent must be a hex colour like #6d5cff.');
      next.accent = String(req.body.accent);
    }
    run('UPDATE users SET display_name = ?, bio = ?, avatar = ?, accent = ? WHERE id = ?', [
      next.display_name,
      next.bio,
      next.avatar,
      next.accent,
      req.user.id,
    ]);
    audit(req.user.id, 'user.profile.update', req.user.id);
    res.json({ user: selfUser(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
  }),
);

router.get(
  '/:username',
  route((req, res) => {
    const row = get('SELECT * FROM users WHERE username = ?', [req.params.username]);
    if (!row) throw notFound('Player not found.');
    const viewerId = req.user?.id || null;
    const visibleGames = row.id === viewerId ? null : 'published';
    const games = all(
      `${GAME_SELECT} WHERE g.owner_id = ? ${visibleGames ? 'AND g.status = ?' : "AND g.status != 'removed'"} ORDER BY g.published_at DESC, g.updated_at DESC LIMIT 24`,
      visibleGames ? [row.id, visibleGames] : [row.id],
    ).map((g) => gameCard(g));
    const playStats = get('SELECT COUNT(*) AS plays FROM plays_log pl JOIN games g ON g.id = pl.game_id WHERE g.owner_id = ?', [row.id]);
    const likes = get('SELECT COUNT(*) AS likes FROM likes l JOIN games g ON g.id = l.game_id WHERE g.owner_id = ?', [row.id]);
    res.json({
      user: publicUser(row),
      stats: {
        games: get("SELECT COUNT(*) AS n FROM games WHERE owner_id = ? AND status = 'published'", [row.id]).n,
        plays: playStats.plays || 0,
        likes: likes.likes || 0,
        friends: friendIds(row.id).length,
        joinedAt: row.created_at,
      },
      games,
      relation: relationBetween(viewerId, row.id),
      isSelf: viewerId === row.id,
    });
  }),
);

export default router;
