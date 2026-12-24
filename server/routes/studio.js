/** KIYO STUDIO: game drafts, visual editor autosave, versions, restore, publish, passes, dashboard, export/import. */
import { Router } from 'express';
import { get, all, run, tx } from '../db.js';
import { requireAuth, upgradeToCreator } from '../auth.js';
import {
  badRequest,
  forbidden,
  notFound,
  id,
  now,
  parseJson,
  cleanText,
  optionalText,
  requireText,
  requireInt,
  route,
  uniqueSlug,
  slugify,
  audit,
  notify,
  rateLimit,
  boolFlag,
} from '../lib/util.js';
import { GAME_SELECT, gameCard, versionView, passView, defaultCover, coverView } from '../lib/views.js';
import { validatePackage, emptyPackage, packageSummary, ENGINES, MAX_PACKAGE_BYTES } from '../lib/packages.js';
import { generateGamePackage, suggestTitle } from '../lib/generator.js';
import { CATEGORIES, COVER_PATTERNS, MAX_VERSIONS_PER_GAME, MAX_PASSES_PER_GAME } from '../lib/catalog.js';
import { ECONOMY } from '../lib/ledger.js';
import { mirrorGame } from '../supabase.js';

const router = Router();
router.use(requireAuth);

/** Loads a game owned by the signed-in user (or 404). */
function ownedGame(req) {
  const row = get('SELECT * FROM games WHERE id = ?', [String(req.params.id || '')]);
  if (!row) throw notFound('Game not found.');
  if (row.owner_id !== req.user.id) throw forbidden('You can only manage your own games.');
  return row;
}

function initialPackage(engine) {
  if (engine === 'galatrix') {
    return {
      format: 'kiyopkg/1',
      engine: 'galatrix',
      mode: 'external',
      galatrix: { entry: 'bundle/index.gbx', bundleVersion: '1.0.0', entryScene: 'main' },
      bounds: { width: 0, height: 0 },
      entities: [],
    };
  }
  return emptyPackage(engine === 'kiyo-3d' ? 'kiyo-3d' : 'kiyo-2d');
}

function nextVersionNumber(gameId) {
  return (get('SELECT MAX(version) AS v FROM game_versions WHERE game_id = ?', [gameId])?.v || 0) + 1;
}

function normalizedCover(input, title) {
  const fallback = defaultCover(title);
  if (!input || typeof input !== 'object') return fallback;
  const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  return {
    c1: HEX_RE.test(String(input.c1)) ? String(input.c1) : fallback.c1,
    c2: HEX_RE.test(String(input.c2)) ? String(input.c2) : fallback.c2,
    emoji: cleanText(input.emoji, 8) || fallback.emoji,
    pattern: COVER_PATTERNS.includes(input.pattern) ? input.pattern : fallback.pattern,
  };
}

function parsePackageBody(raw) {
  let pkg = raw;
  if (typeof raw === 'string') {
    try {
      pkg = JSON.parse(raw);
    } catch {
      throw badRequest('The package is not valid JSON.');
    }
  }
  if (!pkg || typeof pkg !== 'object') throw badRequest('A package object is required.');
  if (Buffer.byteLength(JSON.stringify(pkg)) > MAX_PACKAGE_BYTES) {
    throw badRequest(`Packages are limited to ${MAX_PACKAGE_BYTES / 1000} KB.`);
  }
  const result = validatePackage(pkg);
  if (!result.ok) throw badRequest(result.errors.join(' '), 'invalid_package');
  return result.value;
}

function saveVersionRow(game, pkg, { label = '', notes = '', restoredFrom = null, createdBy }) {
  const count = get('SELECT COUNT(*) AS n FROM game_versions WHERE game_id = ?', [game.id]).n;
  if (count >= MAX_VERSIONS_PER_GAME) {
    throw badRequest(`This game already has ${MAX_VERSIONS_PER_GAME} versions. Delete is not automatic — reuse or export older versions before saving more.`);
  }
  const versionId = id();
  const versionNumber = nextVersionNumber(game.id);
  const ts = now();
  run(
    'INSERT INTO game_versions (id, game_id, version, label, notes, package, created_by, restored_from, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [versionId, game.id, versionNumber, label, notes, JSON.stringify(pkg), createdBy, restoredFrom, ts],
  );
  run('UPDATE games SET current_version_id = ?, engine = ?, updated_at = ? WHERE id = ?', [versionId, pkg.engine, ts, game.id]);
  return get('SELECT * FROM game_versions WHERE id = ?', [versionId]);
}

/* ---------------------------- Game management ---------------------------- */

router.get(
  '/games',
  route((req, res) => {
    const rows = all(`${GAME_SELECT} WHERE g.owner_id = ? ORDER BY g.updated_at DESC`, [req.user.id]);
    res.json({ games: rows.map((row) => gameCard(row, { currentVersionPackage: undefined })) });
  }),
);

router.post(
  '/games',
  route((req, res) => {
    rateLimit(`studio-create:${req.user.id}`, 20, 10 * 60 * 1000);
    const title = requireText(req.body?.title, 'Title', { min: 3, max: 60 });
    const description = optionalText(req.body?.description, 'Description', { max: 1000 });
    const engine = ENGINES.includes(req.body?.engine) ? req.body.engine : 'kiyo-2d';
    const category = CATEGORIES.includes(req.body?.category) ? req.body.category : 'Adventure';
    const slug = uniqueSlug(slugify(title, 'game'));
    const gameId = id();
    const ts = now();
    const cover = defaultCover(title);
    upgradeToCreator(req.user);
    tx(() => {
      run(
        "INSERT INTO games (id, slug, owner_id, title, description, category, tags, cover, engine, multiplayer, status, plays, featured, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,0,?,?)",
        [gameId, slug, req.user.id, title, description, category, '[]', JSON.stringify(cover), engine, 0, 'draft', ts, ts],
      );
      const game = get('SELECT * FROM games WHERE id = ?', [gameId]);
      const pkg = parsePackageBody(initialPackage(engine));
      saveVersionRow(game, pkg, { label: 'Starter scene', notes: 'Created by Kiyo Studio', createdBy: req.user.id });
      audit(req.user.id, 'studio.game.create', gameId, { title, engine });
    });
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [gameId]);
    const version = get('SELECT * FROM game_versions WHERE id = ?', [row.current_version_id]);
    res.status(201).json({ game: gameCard(row), version: versionView(version, true) });
  }),
);

router.get(
  '/games/:id',
  route((req, res) => {
    const game = ownedGame(req);
    const versions = all('SELECT * FROM game_versions WHERE game_id = ? ORDER BY version DESC', [game.id]).map((v) => versionView(v));
    const passes = all(
      `SELECT p.*, (SELECT COUNT(*) FROM pass_purchases pp WHERE pp.pass_id = p.id) AS sales FROM game_passes p WHERE p.game_id = ? ORDER BY p.created_at DESC`,
      [game.id],
    ).map((p) => passView(p, { sales: p.sales || 0 }));
    const revenue = get(
      `SELECT COALESCE(SUM(pp.creator_share), 0) AS earned, COUNT(*) AS sales FROM pass_purchases pp WHERE pp.game_id = ?`,
      [game.id],
    );
    const currentVersion = game.current_version_id ? get('SELECT * FROM game_versions WHERE id = ?', [game.current_version_id]) : null;
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    res.json({
      game: gameCard(row),
      versions,
      passes,
      currentPackage: currentVersion ? parseJson(currentVersion.package, null) : null,
      currentPanel: parseJson(game.editor_layout, null),
      stats: { plays: game.plays, likes: row.likes || 0, sales: revenue.sales || 0, earned: revenue.earned || 0 },
    });
  }),
);

router.patch(
  '/games/:id',
  route((req, res) => {
    const game = ownedGame(req);
    const next = {
      title: req.body?.title !== undefined ? requireText(req.body.title, 'Title', { min: 3, max: 60 }) : game.title,
      description: req.body?.description !== undefined ? optionalText(req.body.description, 'Description', { max: 1000 }) : game.description,
      category: req.body?.category !== undefined ? (CATEGORIES.includes(req.body.category) ? req.body.category : game.category) : game.category,
      tags: game.tags,
      cover: game.cover,
    };
    if (req.body?.tags !== undefined) {
      if (!Array.isArray(req.body.tags)) throw badRequest('Tags must be a list.');
      next.tags = JSON.stringify(
        [...new Set(req.body.tags.map((t) => cleanText(t, 20).toLowerCase()).filter(Boolean))].slice(0, 6),
      );
    }
    if (req.body?.cover !== undefined) {
      next.cover = JSON.stringify(normalizedCover(req.body.cover, next.title));
    }
    if (req.body?.editorLayout !== undefined) {
      const layout = JSON.stringify(req.body.editorLayout ?? null);
      if (layout.length > 20000) throw badRequest('Editor layout is too large.');
      run('UPDATE games SET editor_layout = ? WHERE id = ?', [layout, game.id]);
    }
    run('UPDATE games SET title = ?, description = ?, category = ?, tags = ?, cover = ?, updated_at = ? WHERE id = ?', [
      next.title,
      next.description,
      next.category,
      next.tags,
      next.cover,
      now(),
      game.id,
    ]);
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    res.json({ game: gameCard(row) });
  }),
);

/* ------------------------------ Versioning ------------------------------ */

router.post(
  '/games/:id/versions',
  route((req, res) => {
    const game = ownedGame(req);
    rateLimit(`studio-save:${req.user.id}`, 120, 10 * 60 * 1000);
    const pkg = parsePackageBody(req.body?.package);
    const label = cleanText(req.body?.label, 60) || `Version ${nextVersionNumber(game.id)}`;
    const notes = cleanText(req.body?.notes, 300);
    let version;
    tx(() => {
      version = saveVersionRow(game, pkg, { label, notes, createdBy: req.user.id });
      audit(req.user.id, 'studio.version.save', game.id, { version: version.version });
    });
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    res.status(201).json({ version: versionView(version), game: gameCard(row) });
  }),
);

router.get(
  '/games/:id/versions/:versionId',
  route((req, res) => {
    const game = ownedGame(req);
    const version = get('SELECT * FROM game_versions WHERE id = ? AND game_id = ?', [req.params.versionId, game.id]);
    if (!version) throw notFound('Version not found.');
    res.json({ version: versionView(version, true) });
  }),
);

router.post(
  '/games/:id/versions/:versionId/restore',
  route((req, res) => {
    const game = ownedGame(req);
    const source = get('SELECT * FROM game_versions WHERE id = ? AND game_id = ?', [req.params.versionId, game.id]);
    if (!source) throw notFound('Version not found.');
    const pkg = parsePackageBody(source.package);
    let version;
    tx(() => {
      version = saveVersionRow(game, pkg, {
        label: `Restored from v${source.version}`,
        notes: `Restored from "${source.label}" (v${source.version})`,
        restoredFrom: source.id,
        createdBy: req.user.id,
      });
      audit(req.user.id, 'studio.version.restore', game.id, { fromVersion: source.version, newVersion: version.version });
    });
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    res.status(201).json({ version: versionView(version), game: gameCard(row) });
  }),
);

/* ------------------------ Creation, import, export ----------------------- */

router.post(
  '/games/:id/generate',
  route((req, res) => {
    const game = ownedGame(req);
    rateLimit(`studio-forge:${req.user.id}`, 40, 10 * 60 * 1000);
    const prompt = requireText(req.body?.prompt, 'Prompt', { min: 4, max: 400 });
    const engine = ['kiyo-2d', 'kiyo-3d'].includes(req.body?.engine) ? req.body.engine : game.engine === 'kiyo-3d' ? 'kiyo-3d' : undefined;
    const raw = generateGamePackage(prompt, {
      engine,
      mode: req.body?.mode || undefined,
      theme: cleanText(req.body?.theme, 30) || undefined,
      seed: cleanText(req.body?.seed, 60) || undefined,
    });
    const valid = validatePackage(raw);
    if (!valid.ok) throw badRequest(`Generation failed validation: ${valid.errors.join(' ')}`, 'invalid_package');
    res.json({
      package: valid.value,
      suggestedTitle: suggestTitle(prompt),
      summary: packageSummary(valid.value),
      engine: 'kiyo-forge',
    });
  }),
);

router.post(
  '/games/:id/import',
  route((req, res) => {
    const game = ownedGame(req);
    const pkg = parsePackageBody(req.body?.package);
    const label = cleanText(req.body?.label, 60) || `Imported package (${pkg.engine})`;
    const notes = cleanText(req.body?.notes, 300);
    let version;
    tx(() => {
      version = saveVersionRow(game, pkg, { label, notes: notes || 'Imported via KIYOPKG', createdBy: req.user.id });
      audit(req.user.id, 'studio.version.import', game.id, { engine: pkg.engine, version: version.version });
    });
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    res.status(201).json({ version: versionView(version), game: gameCard(row) });
  }),
);

router.get(
  '/games/:id/export',
  route((req, res) => {
    const game = ownedGame(req);
    const versions = all('SELECT * FROM game_versions WHERE game_id = ? ORDER BY version ASC', [game.id]).map((v) => versionView(v, true));
    const current = versions.find((v) => v.id === game.current_version_id) || null;
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    audit(req.user.id, 'studio.game.export', game.id, { versions: versions.length });
    res.setHeader('Content-Disposition', `attachment; filename="${game.slug}-kiyopkg-export.json"`);
    res.json({
      format: 'kiyopkg-export/1',
      exportedAt: new Date().toISOString(),
      game: gameCard(row),
      currentVersionId: game.current_version_id,
      currentPackage: current ? current.package : null,
      versions,
    });
  }),
);

/* -------------------------------- Publish -------------------------------- */

router.post(
  '/games/:id/publish',
  route((req, res) => {
    const game = ownedGame(req);
    if (game.status === 'removed') throw forbidden('This game was removed by moderation and cannot be republished.');
    const version = game.current_version_id ? get('SELECT * FROM game_versions WHERE id = ?', [game.current_version_id]) : null;
    if (!version) throw badRequest('Save a version before publishing.');
    const pkg = parsePackageBody(version.package);
    if (pkg.engine === 'galatrix') {
      throw badRequest(
        'Galatrix packages are stored and exportable, but publishing requires the Galatrix runtime integration, which is not connected yet.',
        'galatrix_not_connected',
      );
    }
    if (game.description.trim().length < 10) {
      throw badRequest('Add a description of at least 10 characters before publishing so players know what they are opening.');
    }
    const ts = now();
    run("UPDATE games SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ?, removed_reason = '' WHERE id = ?", [
      ts,
      ts,
      game.id,
    ]);
    audit(req.user.id, 'studio.game.publish', game.id, { version: version.version });
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    mirrorGame(row);
    res.json({ game: gameCard(row) });
  }),
);

router.post(
  '/games/:id/unpublish',
  route((req, res) => {
    const game = ownedGame(req);
    if (game.status === 'removed') throw forbidden('This game was removed by moderation.');
    run("UPDATE games SET status = 'unlisted', updated_at = ? WHERE id = ?", [now(), game.id]);
    audit(req.user.id, 'studio.game.unpublish', game.id);
    const row = get(`${GAME_SELECT} WHERE g.id = ?`, [game.id]);
    res.json({ game: gameCard(row) });
  }),
);

/* ------------------------------- Game Passes ------------------------------ */

router.post(
  '/games/:id/passes',
  route((req, res) => {
    const game = ownedGame(req);
    const count = get('SELECT COUNT(*) AS n FROM game_passes WHERE game_id = ?', [game.id]).n;
    if (count >= MAX_PASSES_PER_GAME) throw badRequest(`A game can have at most ${MAX_PASSES_PER_GAME} Game Passes.`);
    const name = requireText(req.body?.name, 'Pass name', { min: 2, max: 40 });
    const description = optionalText(req.body?.description, 'Description', { max: 200 });
    const perk = requireText(req.body?.perk, 'Perk', { min: 2, max: 80 });
    const price = requireInt(req.body?.price, 'Price', { min: 1, max: ECONOMY.MAX_PASS_PRICE });
    const passId = id();
    run(
      'INSERT INTO game_passes (id, game_id, creator_id, name, description, perk, price, active, created_at) VALUES (?,?,?,?,?,?,?,1,?)',
      [passId, game.id, req.user.id, name, description, perk, price, now()],
    );
    audit(req.user.id, 'studio.pass.create', passId, { gameId: game.id, price });
    res.status(201).json({ pass: passView(get('SELECT * FROM game_passes WHERE id = ?', [passId])) });
  }),
);

router.patch(
  '/passes/:passId',
  route((req, res) => {
    const pass = get('SELECT * FROM game_passes WHERE id = ?', [req.params.passId]);
    if (!pass) throw notFound('Game Pass not found.');
    if (pass.creator_id !== req.user.id) throw forbidden('You can only edit your own Game Passes.');
    const next = {
      name: req.body?.name !== undefined ? requireText(req.body.name, 'Pass name', { min: 2, max: 40 }) : pass.name,
      description: req.body?.description !== undefined ? optionalText(req.body.description, 'Description', { max: 200 }) : pass.description,
      perk: req.body?.perk !== undefined ? requireText(req.body.perk, 'Perk', { min: 2, max: 80 }) : pass.perk,
      price: req.body?.price !== undefined ? requireInt(req.body.price, 'Price', { min: 1, max: ECONOMY.MAX_PASS_PRICE }) : pass.price,
      active: req.body?.active !== undefined ? (boolFlag(req.body.active) ? 1 : 0) : pass.active,
    };
    run('UPDATE game_passes SET name = ?, description = ?, perk = ?, price = ?, active = ? WHERE id = ?', [
      next.name,
      next.description,
      next.perk,
      next.price,
      next.active,
      pass.id,
    ]);
    const sales = get('SELECT COUNT(*) AS n FROM pass_purchases WHERE pass_id = ?', [pass.id]).n;
    res.json({ pass: passView(get('SELECT * FROM game_passes WHERE id = ?', [pass.id]), { sales }) });
  }),
);

router.delete(
  '/passes/:passId',
  route((req, res) => {
    const pass = get('SELECT * FROM game_passes WHERE id = ?', [req.params.passId]);
    if (!pass) throw notFound('Game Pass not found.');
    if (pass.creator_id !== req.user.id) throw forbidden('You can only remove your own Game Passes.');
    const sales = get('SELECT COUNT(*) AS n FROM pass_purchases WHERE pass_id = ?', [pass.id]).n;
    if (sales > 0) {
      // Never invalidate purchases already made: deactivate instead.
      run('UPDATE game_passes SET active = 0 WHERE id = ?', [pass.id]);
      res.json({ ok: true, deactivated: true, message: 'Pass has owners, so it was deactivated instead of deleted.' });
    } else {
      run('DELETE FROM game_passes WHERE id = ?', [pass.id]);
      res.json({ ok: true, deactivated: false });
    }
  }),
);

/* ------------------------------- Dashboard ------------------------------- */

router.get(
  '/dashboard',
  route((req, res) => {
    const uid = req.user.id;
    const games = all(`${GAME_SELECT} WHERE g.owner_id = ? ORDER BY g.updated_at DESC`, [uid]).map((row) => {
      const revenue = get('SELECT COALESCE(SUM(creator_share), 0) AS earned, COUNT(*) AS sales FROM pass_purchases WHERE game_id = ?', [row.id]);
      return gameCard(row, { sales: revenue.sales || 0, earned: revenue.earned || 0 });
    });
    const totals = get(
      `SELECT COALESCE(SUM(pp.creator_share), 0) AS earned, COUNT(pp.id) AS sales
       FROM pass_purchases pp JOIN games g ON g.id = pp.game_id WHERE g.owner_id = ?`,
      [uid],
    );
    const playsTotal = get('SELECT COALESCE(SUM(plays), 0) AS n FROM games WHERE owner_id = ?', [uid]).n;
    const likesTotal = get('SELECT COUNT(*) AS n FROM likes l JOIN games g ON g.id = l.game_id WHERE g.owner_id = ?', [uid]).n;
    const recentSales = all(
      `SELECT pp.*, p.name AS pass_name, g.title AS game_title, g.slug AS game_slug, u.username AS buyer_username
       FROM pass_purchases pp JOIN game_passes p ON p.id = pp.pass_id JOIN games g ON g.id = pp.game_id JOIN users u ON u.id = pp.user_id
       WHERE g.owner_id = ? ORDER BY pp.created_at DESC LIMIT 12`,
      [uid],
    ).map((s) => ({
      id: s.id,
      amount: s.price,
      earned: s.creator_share,
      platformFee: s.platform_share,
      passName: s.pass_name,
      gameTitle: s.game_title,
      gameSlug: s.game_slug,
      buyer: s.buyer_username,
      createdAt: s.created_at,
    }));
    const days = 14;
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const buckets = new Map();
    for (let i = 0; i < days; i += 1) {
      const d = new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10);
      buckets.set(d, 0);
    }
    for (const row of all(
      `SELECT pp.creator_share AS share, pp.created_at AS ts FROM pass_purchases pp JOIN games g ON g.id = pp.game_id WHERE g.owner_id = ? AND pp.created_at >= ?`,
      [uid, start.getTime()],
    )) {
      const key = new Date(row.ts).toISOString().slice(0, 10);
      if (buckets.has(key)) buckets.set(key, buckets.get(key) + row.share);
    }
    const recentPlays = all(
      `SELECT pl.created_at AS ts, g.title AS game_title FROM plays_log pl JOIN games g ON g.id = pl.game_id WHERE g.owner_id = ? ORDER BY pl.created_at DESC LIMIT 10`,
      [uid],
    );
    res.json({
      games,
      totals: {
        games: games.length,
        published: games.filter((g) => g.status === 'published').length,
        plays: playsTotal,
        likes: likesTotal,
        sales: totals.sales || 0,
        earned: totals.earned || 0,
      },
      recentSales,
      revenueSeries: [...buckets.entries()].map(([day, amount]) => ({ day, amount })),
      recentPlays: recentPlays.map((p) => ({ at: p.ts, gameTitle: p.game_title })),
    });
  }),
);

export { packageSummary, coverView, notify };
export default router;
