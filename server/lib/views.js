/** API view mappers: database rows -> response shapes. */
import { parseJson } from './util.js';

export const GAME_SELECT = `
  SELECT g.*,
    u.username AS owner_username, u.display_name AS owner_display_name, u.avatar AS owner_avatar, u.accent AS owner_accent,
    (SELECT COUNT(*) FROM likes l WHERE l.game_id = g.id) AS likes,
    (SELECT COUNT(*) FROM game_versions v WHERE v.game_id = g.id) AS version_count,
    (SELECT v.version FROM game_versions v WHERE v.id = g.current_version_id) AS current_version,
    (SELECT COUNT(*) FROM pass_purchases p WHERE p.game_id = g.id) AS pass_sales
  FROM games g LEFT JOIN users u ON u.id = g.owner_id
`;

const COVERS = [
  { c1: '#1b1140', c2: '#5b2a86', emoji: '🚀', pattern: 'orbs' },
  { c1: '#07203a', c2: '#0f6d8a', emoji: '🌊', pattern: 'waves' },
  { c1: '#2a0b1f', c2: '#a2266b', emoji: '🔥', pattern: 'grid' },
  { c1: '#06231a', c2: '#1f7a4d', emoji: '🌿', pattern: 'orbs' },
  { c1: '#241202', c2: '#b4620b', emoji: '⭐', pattern: 'grid' },
  { c1: '#0a0a1f', c2: '#3d3d9e', emoji: '🧊', pattern: 'waves' },
];

export function defaultCover(title = '') {
  const hash = [...String(title)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return COVERS[hash % COVERS.length];
}

export function coverView(raw, title) {
  const parsed = parseJson(raw, null);
  const fallback = defaultCover(title);
  if (!parsed || typeof parsed !== 'object') return fallback;
  return {
    c1: typeof parsed.c1 === 'string' ? parsed.c1 : fallback.c1,
    c2: typeof parsed.c2 === 'string' ? parsed.c2 : fallback.c2,
    emoji: typeof parsed.emoji === 'string' && parsed.emoji.trim() ? parsed.emoji.slice(0, 8) : fallback.emoji,
    pattern: ['orbs', 'waves', 'grid'].includes(parsed.pattern) ? parsed.pattern : fallback.pattern,
  };
}

export function ownerView(row) {
  return {
    id: row.owner_id,
    username: row.owner_username || 'unknown',
    displayName: row.owner_display_name || row.owner_username || 'unknown',
    avatar: row.owner_avatar || '🙂',
    accent: row.owner_accent || '#6d5cff',
  };
}

export function gameCard(row, extra = {}) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    category: row.category,
    tags: parseJson(row.tags, []),
    cover: coverView(row.cover, row.title),
    engine: row.engine,
    multiplayer: Boolean(row.multiplayer),
    status: row.status,
    featured: Boolean(row.featured),
    plays: row.plays,
    likes: row.likes || 0,
    versionCount: row.version_count || 0,
    currentVersion: row.current_version || null,
    passSales: row.pass_sales || 0,
    owner: ownerView(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at || null,
    removedReason: row.removed_reason || '',
    ...extra,
  };
}

export function versionView(row, includePackage = false) {
  return {
    id: row.id,
    gameId: row.game_id,
    version: row.version,
    label: row.label,
    notes: row.notes,
    createdAt: row.created_at,
    createdBy: row.created_by,
    restoredFrom: row.restored_from || null,
    sizeBytes: row.package ? Buffer.byteLength(row.package) : 0,
    ...(includePackage ? { package: parseJson(row.package, null) } : {}),
  };
}

export function passView(row, extra = {}) {
  return {
    id: row.id,
    gameId: row.game_id,
    creatorId: row.creator_id,
    name: row.name,
    description: row.description,
    perk: row.perk,
    price: row.price,
    active: Boolean(row.active),
    createdAt: row.created_at,
    ...extra,
  };
}

export function messageView(row) {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    body: row.body,
    createdAt: row.created_at,
    readAt: row.read_at || null,
  };
}

export function notificationView(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.read_at || null,
    createdAt: row.created_at,
  };
}

export function reportView(row) {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    reporterId: row.reporter_id,
    reason: row.reason,
    details: row.details,
    status: row.status,
    createdAt: row.created_at,
    resolvedBy: row.resolved_by || null,
    resolution: row.resolution,
    resolvedAt: row.resolved_at || null,
  };
}
