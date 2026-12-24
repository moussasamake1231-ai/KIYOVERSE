/** Social system: friends, private messaging, notifications and player reports. */
import { Router } from 'express';
import { get, all, run, tx } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  badRequest,
  forbidden,
  notFound,
  publicUser,
  requireText,
  cleanText,
  id,
  now,
  notify,
  audit,
  route,
  rateLimit,
} from '../lib/util.js';
import { areFriends, relationBetween, friendIds } from '../lib/friends.js';
import { messageView, notificationView, reportView, gameCard, GAME_SELECT } from '../lib/views.js';

const router = Router();

/* ------------------------------- Friends ------------------------------- */

router.get(
  '/friends',
  requireAuth,
  route((req, res) => {
    const uid = req.user.id;
    const rows = all('SELECT * FROM friends WHERE requester_id = ? OR addressee_id = ? ORDER BY created_at DESC', [uid, uid]);
    const friends = [];
    const incoming = [];
    const outgoing = [];
    for (const row of rows) {
      const otherId = row.requester_id === uid ? row.addressee_id : row.requester_id;
      const other = get('SELECT * FROM users WHERE id = ?', [otherId]);
      if (!other) continue;
      const entry = { requestId: row.id, user: publicUser(other), since: row.created_at };
      if (row.status === 'accepted') friends.push(entry);
      else if (row.requester_id === uid) outgoing.push(entry);
      else incoming.push(entry);
    }
    res.json({ friends, incoming, outgoing, online: friends.filter((f) => f.user.status === 'active').length });
  }),
);

router.post(
  '/friends/request',
  requireAuth,
  route((req, res) => {
    const uid = req.user.id;
    rateLimit(`friendreq:${uid}`, 12, 10 * 60 * 1000);
    const username = cleanText(req.body?.username, 40);
    const target = get('SELECT * FROM users WHERE username = ?', [username]);
    if (!target) throw notFound('That player does not exist.');
    if (target.id === uid) throw badRequest('You cannot add yourself.');
    if (target.status !== 'active') throw badRequest('That account is not active.');
    const existing = get('SELECT * FROM friends WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)', [
      uid,
      target.id,
      target.id,
      uid,
    ]);
    if (existing) {
      if (existing.status === 'accepted') throw badRequest('You are already friends.');
      if (existing.requester_id === target.id) {
        // They already requested us: accept immediately.
        run("UPDATE friends SET status = 'accepted', responded_at = ? WHERE id = ?", [now(), existing.id]);
        notify(target.id, 'friend', 'Friend request accepted', `${req.user.display_name || req.user.username} is now your friend.`, `/players/${req.user.username}`);
        res.json({ status: 'accepted' });
        return;
      }
      throw badRequest('A friend request is already pending.', 'already_pending');
    }
    run('INSERT INTO friends (id, requester_id, addressee_id, status, created_at) VALUES (?,?,?,?,?)', [
      id(),
      uid,
      target.id,
      'pending',
      now(),
    ]);
    notify(target.id, 'friend', 'New friend request', `${req.user.display_name || req.user.username} (${req.user.username}) wants to be friends.`, '/friends');
    res.status(201).json({ status: 'pending' });
  }),
);

router.post(
  '/friends/:id/respond',
  requireAuth,
  route((req, res) => {
    const action = String(req.body?.action || '');
    if (!['accept', 'decline'].includes(action)) throw badRequest('Action must be accept or decline.');
    const row = get('SELECT * FROM friends WHERE id = ?', [req.params.id]);
    if (!row) throw notFound('Friend request not found.');
    if (row.addressee_id !== req.user.id) throw forbidden('Only the recipient can respond to this request.');
    if (row.status !== 'pending') throw badRequest('This request was already handled.');
    if (action === 'accept') {
      run("UPDATE friends SET status = 'accepted', responded_at = ? WHERE id = ?", [now(), row.id]);
      notify(row.requester_id, 'friend', 'Friend request accepted', `${req.user.display_name || req.user.username} is now your friend.`, `/players/${req.user.username}`);
    } else {
      run('DELETE FROM friends WHERE id = ?', [row.id]);
    }
    res.json({ ok: true, action });
  }),
);

router.delete(
  '/friends/:id',
  requireAuth,
  route((req, res) => {
    const row = get('SELECT * FROM friends WHERE id = ?', [req.params.id]);
    if (!row) throw notFound('Friend entry not found.');
    if (row.requester_id !== req.user.id && row.addressee_id !== req.user.id) throw forbidden('Not your friend entry.');
    run('DELETE FROM friends WHERE id = ?', [row.id]);
    res.json({ ok: true });
  }),
);

/* ------------------------------ Messaging ------------------------------ */

router.get(
  '/messages',
  requireAuth,
  route((req, res) => {
    const uid = req.user.id;
    const rows = all(
      `SELECT * FROM messages WHERE sender_id = ? OR recipient_id = ? ORDER BY created_at DESC LIMIT 400`,
      [uid, uid],
    );
    const threads = new Map();
    for (const row of rows) {
      const otherId = row.sender_id === uid ? row.recipient_id : row.sender_id;
      if (!threads.has(otherId)) {
        threads.set(otherId, { otherId, lastMessage: row, unread: 0 });
      }
      if (row.recipient_id === uid && !row.read_at) threads.get(otherId).unread += 1;
    }
    const conversations = [];
    for (const thread of threads.values()) {
      const other = get('SELECT * FROM users WHERE id = ?', [thread.otherId]);
      if (!other) continue;
      conversations.push({
        user: publicUser(other),
        lastMessage: { body: thread.lastMessage.body, createdAt: thread.lastMessage.created_at, fromMe: thread.lastMessage.sender_id === uid },
        unread: thread.unread,
      });
    }
    conversations.sort((a, b) => b.lastMessage.createdAt - a.lastMessage.createdAt);
    res.json({ conversations });
  }),
);

router.get(
  '/messages/:userId',
  requireAuth,
  route((req, res) => {
    const uid = req.user.id;
    const other = get('SELECT * FROM users WHERE id = ?', [req.params.userId]);
    if (!other) throw notFound('Player not found.');
    const rows = all(
      'SELECT * FROM messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?) ORDER BY created_at ASC LIMIT 200',
      [uid, other.id, other.id, uid],
    );
    run('UPDATE messages SET read_at = ? WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL', [now(), uid, other.id]);
    res.json({
      user: publicUser(other),
      messages: rows.map(messageView),
      canMessage: areFriends(uid, other.id),
      relation: relationBetween(uid, other.id),
    });
  }),
);

router.post(
  '/messages',
  requireAuth,
  route((req, res) => {
    const uid = req.user.id;
    rateLimit(`msg:${uid}`, 40, 60 * 1000);
    const body = requireText(req.body?.body, 'Message', { min: 1, max: 1000 });
    const recipient = get('SELECT * FROM users WHERE id = ?', [String(req.body?.toUserId || '')]);
    if (!recipient) throw notFound('Recipient not found.');
    if (recipient.status !== 'active') throw badRequest('That account cannot receive messages.');
    if (recipient.id === uid) throw badRequest('You cannot message yourself.');
    if (!areFriends(uid, recipient.id)) throw forbidden('You can only message confirmed friends.', 'not_friends');
    const messageId = id();
    tx(() => {
      run('INSERT INTO messages (id, sender_id, recipient_id, body, created_at) VALUES (?,?,?,?,?)', [messageId, uid, recipient.id, body, now()]);
      notify(recipient.id, 'message', `New message from ${req.user.display_name || req.user.username}`, body.slice(0, 120), `/messages/${uid}`);
    });
    res.status(201).json({ message: messageView(get('SELECT * FROM messages WHERE id = ?', [messageId])) });
  }),
);

/* ---------------------------- Notifications ---------------------------- */

router.get(
  '/notifications',
  requireAuth,
  route((req, res) => {
    const rows = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60', [req.user.id]);
    const unread = get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]).n;
    res.json({ items: rows.map(notificationView), unread });
  }),
);

router.post(
  '/notifications/read',
  requireAuth,
  route((req, res) => {
    if (req.body?.id) {
      run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [now(), String(req.body.id), req.user.id]);
    } else {
      run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [now(), req.user.id]);
    }
    res.json({ ok: true });
  }),
);

/* ------------------------------- Reports ------------------------------- */

router.post(
  '/reports',
  requireAuth,
  route((req, res) => {
    const uid = req.user.id;
    rateLimit(`report:${uid}`, 10, 30 * 60 * 1000);
    const targetType = String(req.body?.targetType || '');
    if (!['game', 'user'].includes(targetType)) throw badRequest('Report target must be a game or a user.');
    const targetId = String(req.body?.targetId || '');
    const reason = requireText(req.body?.reason, 'Reason', { min: 3, max: 120 });
    const details = cleanText(req.body?.details, 600);
    if (targetType === 'game') {
      const game = get('SELECT id FROM games WHERE id = ? OR slug = ?', [targetId, targetId]);
      if (!game) throw notFound('Game not found.');
      run('INSERT INTO reports (id, target_type, target_id, reporter_id, reason, details, status, created_at) VALUES (?,?,?,?,?,?,?,?)', [
        id(),
        'game',
        game.id,
        uid,
        reason,
        details,
        'open',
        now(),
      ]);
    } else {
      const user = get('SELECT id FROM users WHERE id = ?', [targetId]);
      if (!user) throw notFound('Player not found.');
      if (user.id === uid) throw badRequest('You cannot report yourself.');
      run('INSERT INTO reports (id, target_type, target_id, reporter_id, reason, details, status, created_at) VALUES (?,?,?,?,?,?,?,?)', [
        id(),
        'user',
        user.id,
        uid,
        reason,
        details,
        'open',
        now(),
      ]);
    }
    audit(uid, 'report.create', targetId, { targetType, reason });
    res.status(201).json({ ok: true });
  }),
);

export { gameCard, GAME_SELECT, reportView };
export default router;
