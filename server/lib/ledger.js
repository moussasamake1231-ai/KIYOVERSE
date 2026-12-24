/**
 * KIYO ECONOMY ledger.
 *
 * Every balance change is a double-entry style transaction row created inside a
 * single SQLite transaction together with the wallet mutation, so balances can
 * never drift from the ledger. Integer credits only (no floating point money).
 */
import { get, run, all, tx } from '../db.js';
import { badRequest, forbidden, notFound, id, now, parseJson, notify, audit } from './util.js';

export const ECONOMY = {
  SIGNUP_BONUS: 250,
  DAILY_REWARD: 100,
  /** Creator share of each Game Pass sale, in basis points (7000 = 70%). */
  CREATOR_SHARE_BPS: 7000,
  PLATFORM_FEE_BPS: 3000,
  /** Peer transfer fee in basis points (0 = fee-free transfers, architecture supports fees). */
  TRANSFER_FEE_BPS: 0,
  MIN_TRANSFER: 1,
  MAX_TRANSFER: 100000,
  MAX_PASS_PRICE: 50000,
};

export function ensureWallet(userId) {
  const wallet = get('SELECT * FROM wallets WHERE user_id = ?', [userId]);
  if (wallet) return wallet;
  run('INSERT INTO wallets (user_id, balance, lifetime_earned, lifetime_spent, created_at) VALUES (?,0,0,0,?)', [
    userId,
    now(),
  ]);
  return get('SELECT * FROM wallets WHERE user_id = ?', [userId]);
}

export function walletView(userId) {
  const w = ensureWallet(userId);
  return {
    balance: w.balance,
    lifetimeEarned: w.lifetime_earned,
    lifetimeSpent: w.lifetime_spent,
    createdAt: w.created_at,
  };
}

/**
 * Low-level credit. Must be called inside tx().
 * `signed` is added to the balance and `lifetimeEarned` when positive.
 */
function applyCredit(userId, signed) {
  const w = ensureWallet(userId);
  const next = w.balance + signed;
  if (next < 0) throw badRequest('Insufficient KIYO Credits.', 'insufficient_funds');
  if (signed >= 0) {
    run('UPDATE wallets SET balance = ?, lifetime_earned = lifetime_earned + ? WHERE user_id = ?', [next, signed, userId]);
  } else {
    run('UPDATE wallets SET balance = ?, lifetime_spent = lifetime_spent + ? WHERE user_id = ?', [next, -signed, userId]);
  }
}

function recordTransaction({ kind, fromUserId = null, toUserId = null, amount, fee = 0, memo = '', meta = {}, idempotencyKey }) {
  const existing = idempotencyKey
    ? get('SELECT * FROM transactions WHERE idempotency_key = ?', [idempotencyKey])
    : null;
  if (existing) return { transaction: existing, duplicate: true };
  const txId = id();
  run(
    'INSERT INTO transactions (id, kind, from_user_id, to_user_id, amount, fee, memo, meta, idempotency_key, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [txId, kind, fromUserId, toUserId, amount, fee, memo, JSON.stringify(meta), idempotencyKey || id(), now()],
  );
  return { transaction: get('SELECT * FROM transactions WHERE id = ?', [txId]), duplicate: false };
}

export function grantSignupBonus(userId) {
  return tx(() => {
    ensureWallet(userId);
    applyCredit(userId, ECONOMY.SIGNUP_BONUS);
    recordTransaction({ kind: 'signup_bonus', toUserId: userId, amount: ECONOMY.SIGNUP_BONUS, memo: 'Welcome to KIYOVERSE' });
  });
}

export function dailyClaim(userId) {
  const day = new Date().toISOString().slice(0, 10);
  if (get('SELECT 1 AS x FROM daily_claims WHERE user_id = ? AND day = ?', [userId, day])) {
    throw badRequest('Daily reward already claimed today. Come back tomorrow.', 'already_claimed');
  }
  return tx(() => {
    ensureWallet(userId);
    run('INSERT INTO daily_claims (user_id, day, amount) VALUES (?,?,?)', [userId, day, ECONOMY.DAILY_REWARD]);
    applyCredit(userId, ECONOMY.DAILY_REWARD);
    recordTransaction({ kind: 'daily_reward', toUserId: userId, amount: ECONOMY.DAILY_REWARD, memo: `Daily reward ${day}` });
    return ECONOMY.DAILY_REWARD;
  });
}

export function transfer({ fromUserId, toUserId, amount, memo, idempotencyKey }) {
  if (amount < ECONOMY.MIN_TRANSFER || amount > ECONOMY.MAX_TRANSFER) {
    throw badRequest(`Transfers must be between ${ECONOMY.MIN_TRANSFER} and ${ECONOMY.MAX_TRANSFER} credits.`);
  }
  if (fromUserId === toUserId) throw badRequest('You cannot transfer credits to yourself.');
  const recipient = get('SELECT * FROM users WHERE id = ?', [toUserId]);
  if (!recipient || recipient.status !== 'active') throw notFound('Recipient account was not found.');
  return tx(() => {
    const key = idempotencyKey ? `transfer:${fromUserId}:${idempotencyKey}` : null;
    if (key) {
      const seen = get('SELECT * FROM transactions WHERE idempotency_key = ?', [key]);
      if (seen) return { transaction: seen, duplicate: true };
    }
    const fee = Math.floor((amount * ECONOMY.TRANSFER_FEE_BPS) / 10000);
    const net = amount - fee;
    ensureWallet(fromUserId);
    applyCredit(fromUserId, -amount);
    applyCredit(toUserId, net);
    const { transaction } = recordTransaction({
      kind: 'transfer',
      fromUserId,
      toUserId,
      amount,
      fee,
      memo,
      idempotencyKey: key,
    });
    notify(toUserId, 'credits', 'You received KIYO Credits', `${amount - fee} credits from a transfer.`, '/wallet');
    return { transaction, duplicate: false };
  });
}

export function purchasePass({ userId, passId }) {
  const pass = get('SELECT * FROM game_passes WHERE id = ?', [passId]);
  if (!pass || !pass.active) throw notFound('This Game Pass is no longer available.');
  const game = get('SELECT * FROM games WHERE id = ?', [pass.game_id]);
  if (!game || game.status !== 'published') throw badRequest('The game for this Game Pass is not published.');
  if (game.owner_id === userId) throw badRequest('You already own this Game Pass as the creator.');
  if (get('SELECT 1 AS x FROM pass_purchases WHERE pass_id = ? AND user_id = ?', [passId, userId])) {
    throw badRequest('You already own this Game Pass.', 'already_owned');
  }
  return tx(() => {
    const creatorShare = Math.floor((pass.price * ECONOMY.CREATOR_SHARE_BPS) / 10000);
    const platformShare = pass.price - creatorShare;
    ensureWallet(userId);
    applyCredit(userId, -pass.price);
    applyCredit(pass.creator_id, creatorShare);
    const purchaseId = id();
    run(
      'INSERT INTO pass_purchases (id, pass_id, game_id, user_id, price, creator_share, platform_share, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [purchaseId, passId, pass.game_id, userId, pass.price, creatorShare, platformShare, now()],
    );
    const { transaction } = recordTransaction({
      kind: 'pass_purchase',
      fromUserId: userId,
      toUserId: pass.creator_id,
      amount: pass.price,
      fee: platformShare,
      memo: `Game Pass: ${pass.name}`,
      meta: { passId, gameId: pass.game_id, purchaseId },
    });
    notify(
      pass.creator_id,
      'sale',
      'Game Pass sold',
      `${pass.name} sold for ${pass.price} credits — you earned ${creatorShare}.`,
      '/dashboard',
    );
    return { purchaseId, price: pass.price, creatorShare, platformShare, transaction };
  });
}

export function adminGrant({ actorId, userId, amount, reason }) {
  const user = get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) throw notFound('User not found.');
  if (amount <= 0 || amount > 10_000_000) throw badRequest('Grant amount must be between 1 and 10,000,000 credits.');
  return tx(() => {
    ensureWallet(userId);
    applyCredit(userId, amount);
    const { transaction } = recordTransaction({
      kind: 'admin_grant',
      toUserId: userId,
      amount,
      memo: reason || 'Administrator grant',
      meta: { actorId },
    });
    notify(userId, 'credits', 'Credits granted', `${amount} credits were added to your wallet by platform staff.`, '/wallet');
    audit(actorId, 'economy.grant', userId, { amount, reason });
    return transaction;
  });
}

export function transactionView(row) {
  return {
    id: row.id,
    kind: row.kind,
    fromUserId: row.from_user_id,
    toUserId: row.to_user_id,
    amount: row.amount,
    fee: row.fee,
    memo: row.memo,
    meta: parseJson(row.meta, {}),
    createdAt: row.created_at,
  };
}

export function listTransactions(userId, limit = 60) {
  return all(
    'SELECT * FROM transactions WHERE from_user_id = ? OR to_user_id = ? ORDER BY created_at DESC LIMIT ?',
    [userId, userId, limit],
  ).map(transactionView);
}

export function platformRevenue() {
  const row = get('SELECT COALESCE(SUM(fee), 0) AS fees, COUNT(*) AS sales FROM transactions WHERE kind = ?', [
    'pass_purchase',
  ]);
  const other = get('SELECT COALESCE(SUM(fee), 0) AS fees FROM transactions WHERE kind = ?', ['transfer']);
  return {
    gamePassFees: row.fees || 0,
    transferFees: other.fees || 0,
    total: (row.fees || 0) + (other.fees || 0),
    passSales: row.sales || 0,
  };
}

export { forbidden };
