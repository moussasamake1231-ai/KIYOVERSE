/** KIYOVERSE HOME + game ecosystem: discovery, detail, play, scores, likes. */
import { Router } from 'express';
import { get, all, run, tx } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  badRequest,
  notFound,
  forbidden,
  parseJson,
  publicUser,
  requireInt,
  boolFlag,
  rateLimit,
  notify,
  route,
  paginate,
  cleanText,
  now,
  id,
} from '../lib/util.js';
import { GAME_SELECT, gameCard, passView } from '../lib/views.js';
import { CATEGORIES } from '../lib/catalog.js';
import { supabaseStatus } from '../supabase.js';

const router = Router();

function searchFilter(query) {
  const q = cleanText(query.q, 60);
  const category = cleanText(query.category, 40);
  const where = ["g.status = 'published'"];
  const params = [];
  if (q) {
    where.push('(g.title LIKE ? OR g.description LIKE ? OR g.category LIKE ? OR g.tags LIKE ? OR u.username LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (category && category !== 'All') {
    where.push('g.category = ?');
    params.push(category);
  }
  const sort = String(query.sort || 'trending');
  const LIKES = '(SELECT COUNT(*) FROM likes l WHERE l.game_id = g.id)';
  const orderBy =
    sort === 'new'
      ? 'g.published_at DESC, g.created_at DESC'
      : sort === 'top'
        ? `${LIKES} DESC, g.plays DESC`
        : sort === 'plays'
          ? 'g.plays DESC, g.published_at DESC'
          : `(g.plays + ${LIKES} * 4 + g.featured * 250) DESC, g.published_at DESC`;
  return { where: where.join(' AND '), params, orderBy };
}

router.get(
  '/home',
  route((req, res) => {
    const base = `${GAME_SELECT} WHERE g.status = 'published'`;
    const LIKES = '(SELECT COUNT(*) FROM likes l WHERE l.game_id = g.id)';
    const featured = all(`${base} ORDER BY g.featured DESC, g.plays DESC, ${LIKES} DESC LIMIT 6`, []).map((r) => gameCard(r));
    const trending = all(`${base} ORDER BY (g.plays + ${LIKES} * 4) DESC, g.updated_at DESC LIMIT 8`, []).map((r) => gameCard(r));
    const fresh = all(`${base} ORDER BY g.published_at DESC LIMIT 8`, []).map((r) => gameCard(r));
    const topRated = all(`${base} ORDER BY ${LIKES} DESC, g.plays DESC LIMIT 8`, []).map((r) => gameCard(r));

    // Recommendations: categories the viewer liked or played, otherwise trending.
    let recommended = [];
    if (req.user) {
      const cats = all(
        `SELECT g.category, COUNT(*) AS weight FROM (
            SELECT game_id FROM likes WHERE user_id = ?1
            UNION ALL SELECT game_id FROM plays_log WHERE user_id = ?1
         ) activity JOIN games g ON g.id = activity.game_id GROUP BY g.category ORDER BY weight DESC LIMIT 3`,
        [req.user.id],
      ).map((r) => r.category);
      if (cats.length) {
        const marks = cats.map(() => '?').join(',');
        recommended = all(
          `${base} AND g.category IN (${marks}) ORDER BY (g.plays + ${LIKES} * 4) DESC LIMIT 8`,
          cats,
        ).map((r) => gameCard(r));
      }
    }
    if (recommended.length === 0) recommended = trending.slice(0, 4).filter((g) => !g.featured).slice(0, 4);

    const stats = get(
      `SELECT (SELECT COUNT(*) FROM games WHERE status = 'published') AS games,
              (SELECT COUNT(*) FROM users WHERE status = 'active') AS players,
              (SELECT COUNT(*) FROM plays_log) AS plays`,
    );
    res.json({
      featured,
      trending,
      fresh,
      topRated,
      recommended,
      categories: CATEGORIES,
      stats: { games: stats.games, players: stats.players, plays: stats.plays },
      storage: supabaseStatus(),
    });
  }),
);

router.get(
  '/games',
  route((req, res) => {
    const { where, params, orderBy } = searchFilter(req.query);
    const { limit, offset } = paginate(req.query, { defaultLimit: 24, maxLimit: 60 });
    const rows = all(`${GAME_SELECT} WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const total = get(`SELECT COUNT(*) AS n FROM games g LEFT JOIN users u ON u.id = g.owner_id WHERE ${where}`, params).n;
    res.json({ games: rows.map((r) => gameCard(r)), total, limit, offset });
  }),
);

function leaderboard(gameId, limit = 10) {
  return all(
    `SELECT s.score, s.updated_at, u.* FROM scores s JOIN users u ON u.id = s.user_id WHERE s.game_id = ? ORDER BY s.score DESC, s.updated_at ASC LIMIT ?`,
    [gameId, limit],
  ).map((row, index) => ({ rank: index + 1, score: row.score, updatedAt: row.updated_at, user: publicUser(row) }));
}

router.get(
  '/games/:slug',
  route((req, res) => {
    const row = get(`${GAME_SELECT} WHERE g.slug = ?`, [req.params.slug]);
    if (!row) throw notFound('Game not found.');
    const viewerId = req.user?.id || null;
    const isOwner = viewerId === row.owner_id;
    const isAdmin = req.user?.role === 'admin';
    if (row.status !== 'published' && !isOwner && !isAdmin) throw notFound('Game not found.');
    const passes = all('SELECT * FROM game_passes WHERE game_id = ? AND active = 1 ORDER BY price ASC, created_at ASC', [row.id]);
    const owned = viewerId
      ? new Set(all('SELECT pass_id FROM pass_purchases WHERE user_id = ? AND game_id = ?', [viewerId, row.id]).map((r) => r.pass_id))
      : new Set();
    const liked = viewerId ? Boolean(get('SELECT 1 AS x FROM likes WHERE user_id = ? AND game_id = ?', [viewerId, row.id])) : false;
    const currentVersion = row.current_version_id ? get('SELECT * FROM game_versions WHERE id = ?', [row.current_version_id]) : null;
    const pkg = currentVersion ? parseJson(currentVersion.package, null) : null;
    res.json({
      game: gameCard(row),
      leaderboard: leaderboard(row.id),
      passes: passes.map((p) => passView(p, { owned: owned.has(p.id) })),
      ownedPasses: passes.filter((p) => owned.has(p.id)).map((p) => ({ id: p.id, name: p.name, perk: p.perk })),
      liked,
      canEdit: isOwner || isAdmin,
      currentVersion: currentVersion ? { id: currentVersion.id, version: currentVersion.version, label: currentVersion.label, createdAt: currentVersion.created_at, summary: pkg ? { engine: pkg.engine, mode: pkg.mode, entities: (pkg.entities || []).length } : null } : null,
      playable: Boolean(currentVersion) && row.status === 'published' && row.engine !== 'galatrix',
      galatrixNotice:
        row.engine === 'galatrix'
          ? 'This game targets the Galatrix engine. Galatrix is not connected to KIYOVERSE yet, so it cannot be played here until the runtime integration is completed.'
          : null,
    });
  }),
);

/** Loads a playable version package for a game, allowing owners to preview drafts. */
export function resolvePlayable(slug, user) {
  const row = get(`${GAME_SELECT} WHERE g.slug = ?`, [slug]);
  if (!row) throw notFound('Game not found.');
  const viewerId = user?.id || null;
  const isOwner = viewerId === row.owner_id;
  const isAdmin = user?.role === 'admin';
  if (row.status !== 'published' && !isOwner && !isAdmin) throw notFound('Game not found.');
  if (row.status === 'removed' && !isAdmin) throw notFound('This game was removed by moderation.');
  if (row.engine === 'galatrix') {
    throw badRequest(
      'This game uses the Galatrix engine, which is not connected yet. Export the package or switch the game to a KIYOVERSE runtime to play it now.',
      'galatrix_not_connected',
    );
  }
  if (!row.current_version_id) throw badRequest('This game has no saved version to play yet.', 'no_version');
  const version = get('SELECT * FROM game_versions WHERE id = ?', [row.current_version_id]);
  if (!version) throw badRequest('This game has no saved version to play yet.', 'no_version');
  const pkg = parseJson(version.package, null);
  if (!pkg) throw badRequest('The current version package is invalid.', 'invalid_package');
  return { row, version, pkg, isOwner, isAdmin };
}

router.post(
  '/games/:slug/play',
  route((req, res) => {
    const { row, version, pkg, isOwner, isAdmin } = resolvePlayable(req.params.slug, req.user);
    const preview = boolFlag(req.body?.preview) || row.status !== 'published';
    if (!preview) {
      tx(() => {
        run('UPDATE games SET plays = plays + 1 WHERE id = ?', [row.id]);
        run('INSERT INTO plays_log (game_id, user_id, version_id, created_at) VALUES (?,?,?,?)', [row.id, req.user?.id || null, version.id, now()]);
      });
    }
    const ownedPasses = req.user
      ? all('SELECT p.id, p.name, p.perk FROM game_passes p JOIN pass_purchases pp ON pp.pass_id = p.id WHERE pp.user_id = ? AND p.game_id = ?', [req.user.id, row.id])
      : [];
    res.json({
      game: gameCard(get(`${GAME_SELECT} WHERE g.id = ?`, [row.id])),
      version: { id: version.id, version: version.version, label: version.label },
      package: pkg,
      preview: preview || isOwner || isAdmin,
      ownedPasses,
      canEdit: isOwner || isAdmin,
    });
  }),
);

router.post(
  '/games/:slug/score',
  requireAuth,
  route((req, res) => {
    const { row } = resolvePlayable(req.params.slug, req.user);
    rateLimit(`score:${req.user.id}:${row.id}`, 30, 60 * 1000);
    const score = requireInt(req.body?.score, 'Score', { min: 0, max: 10_000_000 });
    const previousTop = get('SELECT user_id FROM scores WHERE game_id = ? ORDER BY score DESC, updated_at ASC LIMIT 1', [row.id]);
    const mine = get('SELECT * FROM scores WHERE game_id = ? AND user_id = ?', [row.id, req.user.id]);
    let improved = false;
    tx(() => {
      if (!mine) {
        run('INSERT INTO scores (game_id, user_id, score, updated_at) VALUES (?,?,?,?)', [row.id, req.user.id, score, now()]);
        improved = true;
      } else if (score > mine.score) {
        run('UPDATE scores SET score = ?, updated_at = ? WHERE game_id = ? AND user_id = ?', [score, now(), row.id, req.user.id]);
        improved = true;
      }
    });
    const best = get('SELECT score FROM scores WHERE game_id = ? AND user_id = ?', [row.id, req.user.id]);
    const rank = get('SELECT COUNT(*) AS n FROM scores WHERE game_id = ? AND (score > ? OR (score = ? AND updated_at < ?))', [row.id, best.score, best.score, mine?.updated_at || now()]).n + 1;
    if (improved && rank === 1 && (!previousTop || previousTop.user_id !== req.user.id) && row.owner_id !== req.user.id) {
      notify(row.owner_id, 'leaderboard', 'New #1 score on your game', `${req.user.display_name || req.user.username} took first place on ${row.title} with ${score}.`, `/games/${row.slug}`);
    }
    res.json({ best: best.score, rank, improved, leaderboard: leaderboard(row.id) });
  }),
);

router.post(
  '/games/:slug/like',
  requireAuth,
  route((req, res) => {
    const row = get(`${GAME_SELECT} WHERE g.slug = ?`, [req.params.slug]);
    if (!row) throw notFound('Game not found.');
    if (row.status !== 'published') throw badRequest('Only published games can be liked.');
    rateLimit(`like:${req.user.id}`, 60, 60 * 1000);
    const existing = get('SELECT 1 AS x FROM likes WHERE user_id = ? AND game_id = ?', [req.user.id, row.id]);
    if (existing) {
      run('DELETE FROM likes WHERE user_id = ? AND game_id = ?', [req.user.id, row.id]);
    } else {
      run('INSERT INTO likes (user_id, game_id, created_at) VALUES (?,?,?)', [req.user.id, row.id, now()]);
      if (row.owner_id !== req.user.id) {
        notify(row.owner_id, 'like', 'Someone liked your game', `${req.user.display_name || req.user.username} liked ${row.title}.`, `/games/${row.slug}`);
      }
    }
    const likes = get('SELECT COUNT(*) AS n FROM likes WHERE game_id = ?', [row.id]).n;
    res.json({ liked: !existing, likes });
  }),
);

router.get(
  '/games/:slug/leaderboard',
  route((req, res) => {
    const row = get('SELECT * FROM games WHERE slug = ?', [req.params.slug]);
    if (!row) throw notFound('Game not found.');
    res.json({ leaderboard: leaderboard(row.id, 25) });
  }),
);

export { leaderboard, forbidden, id };
export default router;
