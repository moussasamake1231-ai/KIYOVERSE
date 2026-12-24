/** KIYO ECONOMY routes: wallet, daily rewards, transfers, Game Pass marketplace, purchase, history. */
import { Router } from 'express';
import { get, all } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  badRequest,
  notFound,
  cleanText,
  requireInt,
  route,
  rateLimit,
  paginate,
} from '../lib/util.js';
import {
  ECONOMY,
  walletView,
  dailyClaim,
  transfer,
  purchasePass,
  listTransactions,
  transactionView,
} from '../lib/ledger.js';
import { passView, gameCard } from '../lib/views.js';
import { supabaseStatus } from '../supabase.js';

const router = Router();

router.get(
  '/info',
  route((_req, res) => {
    res.json({
      economy: {
        currency: 'KIYO Credits',
        symbol: 'K',
        signupBonus: ECONOMY.SIGNUP_BONUS,
        dailyReward: ECONOMY.DAILY_REWARD,
        creatorSharePercent: ECONOMY.CREATOR_SHARE_BPS / 100,
        platformFeePercent: ECONOMY.PLATFORM_FEE_BPS / 100,
        transferFeePercent: ECONOMY.TRANSFER_FEE_BPS / 100,
        minTransfer: ECONOMY.MIN_TRANSFER,
        maxTransfer: ECONOMY.MAX_TRANSFER,
        maxPassPrice: ECONOMY.MAX_PASS_PRICE,
      },
      storage: supabaseStatus(),
    });
  }),
);

router.get(
  '/marketplace',
  route((req, res) => {
    const q = cleanText(req.query.q, 60);
    const { limit, offset } = paginate(req.query, { defaultLimit: 30, maxLimit: 60 });
    const params = [];
    let where = "g.status = 'published' AND p.active = 1";
    if (q) {
      where += ' AND (p.name LIKE ? OR p.description LIKE ? OR p.perk LIKE ? OR g.title LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    const rows = all(
      `SELECT p.*, g.slug AS game_slug, g.title AS game_title, g.cover AS game_cover, g.category AS game_category, g.engine AS game_engine,
              u.username AS creator_username, u.display_name AS creator_display_name, u.avatar AS creator_avatar,
              (SELECT COUNT(*) FROM pass_purchases pp WHERE pp.pass_id = p.id) AS sales
       FROM game_passes p JOIN games g ON g.id = p.game_id JOIN users u ON u.id = p.creator_id
       WHERE ${where} ORDER BY sales DESC, p.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const owned = req.user
      ? new Set(all('SELECT pass_id FROM pass_purchases WHERE user_id = ?', [req.user.id]).map((r) => r.pass_id))
      : new Set();
    res.json({
      passes: rows.map((row) =>
        passView(row, {
          sales: row.sales || 0,
          owned: owned.has(row.id),
          game: {
            slug: row.game_slug,
            title: row.game_title,
            category: row.game_category,
            engine: row.game_engine,
            cover: gameCard({ title: row.game_title, cover: row.game_cover }).cover,
          },
          creator: {
            username: row.creator_username,
            displayName: row.creator_display_name || row.creator_username,
            avatar: row.creator_avatar || '🙂',
          },
        }),
      ),
    });
  }),
);

router.use(requireAuth);

router.get(
  '/wallet',
  route((req, res) => {
    const day = new Date().toISOString().slice(0, 10);
    const claimed = Boolean(get('SELECT 1 AS x FROM daily_claims WHERE user_id = ? AND day = ?', [req.user.id, day]));
    const sales = get('SELECT COUNT(*) AS n FROM pass_purchases pp JOIN game_passes p ON p.id = pp.pass_id WHERE p.creator_id = ?', [req.user.id]);
    res.json({
      wallet: walletView(req.user.id),
      dailyReward: ECONOMY.DAILY_REWARD,
      claimAvailable: !claimed,
      ownedCount: get('SELECT COUNT(*) AS n FROM pass_purchases WHERE user_id = ?', [req.user.id]).n,
      passSales: sales.n || 0,
    });
  }),
);

router.post(
  '/daily',
  route((req, res) => {
    const amount = dailyClaim(req.user.id);
    res.json({ claimed: amount, wallet: walletView(req.user.id) });
  }),
);

router.get(
  '/transactions',
  route((req, res) => {
    const { limit } = paginate(req.query, { defaultLimit: 60, maxLimit: 200 });
    const rows = all(
      'SELECT * FROM transactions WHERE from_user_id = ? OR to_user_id = ? ORDER BY created_at DESC LIMIT ?',
      [req.user.id, req.user.id, limit],
    );
    const userIds = new Set();
    for (const row of rows) {
      if (row.from_user_id) userIds.add(row.from_user_id);
      if (row.to_user_id) userIds.add(row.to_user_id);
    }
    const names = new Map();
    for (const uid of userIds) {
      const u = get('SELECT username, display_name FROM users WHERE id = ?', [uid]);
      if (u) names.set(uid, u.username);
    }
    res.json({
      transactions: rows.map((row) => ({
        ...transactionView(row),
        direction: row.to_user_id === req.user.id ? 'in' : row.from_user_id === req.user.id ? 'out' : 'system',
        fromUsername: row.from_user_id ? names.get(row.from_user_id) || null : null,
        toUsername: row.to_user_id ? names.get(row.to_user_id) || null : null,
      })),
    });
  }),
);

router.post(
  '/transfer',
  route((req, res) => {
    rateLimit(`transfer:${req.user.id}`, 20, 10 * 60 * 1000);
    const amount = requireInt(req.body?.amount, 'Amount', { min: ECONOMY.MIN_TRANSFER, max: ECONOMY.MAX_TRANSFER });
    const memo = cleanText(req.body?.memo, 120);
    const idempotencyKey = cleanText(req.body?.idempotencyKey, 80) || undefined;
    const username = cleanText(req.body?.toUsername, 40);
    const recipient = get('SELECT * FROM users WHERE username = ?', [username]);
    if (!recipient) throw notFound('Recipient username was not found.');
    if (recipient.id === req.user.id) throw badRequest('You cannot transfer credits to yourself.');
    const result = transfer({
      fromUserId: req.user.id,
      toUserId: recipient.id,
      amount,
      memo: memo || `Transfer to ${recipient.username}`,
      idempotencyKey,
    });
    res.status(201).json({
      transaction: transactionView(result.transaction),
      duplicate: result.duplicate,
      wallet: walletView(req.user.id),
    });
  }),
);

router.post(
  '/purchase',
  route((req, res) => {
    rateLimit(`purchase:${req.user.id}`, 40, 10 * 60 * 1000);
    const passId = String(req.body?.passId || '');
    const result = purchasePass({ userId: req.user.id, passId });
    res.status(201).json({
      purchase: { id: result.purchaseId, price: result.price, creatorShare: result.creatorShare, platformShare: result.platformShare },
      wallet: walletView(req.user.id),
    });
  }),
);

router.get(
  '/owned',
  route((req, res) => {
    const rows = all(
      `SELECT p.*, pp.price AS paid_price, pp.created_at AS purchased_at, g.slug AS game_slug, g.title AS game_title, g.engine AS game_engine, g.cover AS game_cover
       FROM pass_purchases pp JOIN game_passes p ON p.id = pp.pass_id JOIN games g ON g.id = p.game_id
       WHERE pp.user_id = ? ORDER BY pp.created_at DESC`,
      [req.user.id],
    );
    res.json({
      passes: rows.map((row) =>
        passView(row, {
          paidPrice: row.paid_price,
          purchasedAt: row.purchased_at,
          game: { slug: row.game_slug, title: row.game_title, engine: row.game_engine, cover: gameCard({ title: row.game_title, cover: row.game_cover }).cover },
        }),
      ),
    });
  }),
);

export default router;
