/** Friendship helper shared by profile, social and messaging routes. */
import { get, all } from '../db.js';

export function areFriends(a, b) {
  if (!a || !b) return false;
  return Boolean(
    get("SELECT 1 AS x FROM friends WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))", [a, b, b, a]),
  );
}

export function relationBetween(viewerId, otherId) {
  if (!viewerId || !otherId) return 'none';
  if (viewerId === otherId) return 'self';
  const row = get('SELECT * FROM friends WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)', [
    viewerId,
    otherId,
    otherId,
    viewerId,
  ]);
  if (!row) return 'none';
  if (row.status === 'accepted') return 'friend';
  return row.requester_id === viewerId ? 'outgoing' : 'incoming';
}

export function friendIds(userId) {
  return all("SELECT requester_id, addressee_id FROM friends WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)", [userId, userId]).map(
    (row) => (row.requester_id === userId ? row.addressee_id : row.requester_id),
  );
}
