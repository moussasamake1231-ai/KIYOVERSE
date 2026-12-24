/**
 * KIYOVERSE realtime multiplayer (WebSocket, /ws).
 *
 * Server-authoritative arena rooms for `mode: "arena"` games. The server owns
 * player positions, collisions, orbs, scores and round flow at 20 Hz; clients
 * only send normalized input direction vectors and render snapshots.
 */
import { WebSocketServer } from 'ws';
import { get, run } from './db.js';
import { parseCookies, SESSION_COOKIE } from './auth.js';
import { sha256, now, parseJson, cleanText } from './lib/util.js';

const TICK_MS = 50;
const MAX_PLAYERS_PER_ROOM = 24;
const MAX_ROOMS = 60;
const PLAYER_RADIUS = 14;
const ORB_RADIUS = 10;
const COLORS = ['#5ef2ff', '#ff6bd6', '#ffd166', '#7cf77c', '#9d7bff', '#ff8a5b', '#4dd2ff', '#f76c85'];
const ROOM_RE = /^[a-z0-9_-]{1,18}$/;

/** @type {Map<string, Room>} */
const rooms = new Map();
let wss = null;

function normalizeArena(game, pkg) {
  const is3d = pkg.engine === 'kiyo-3d';
  const scale = is3d ? 24 : 1;
  const width = Math.max(240, Math.min(4000, Math.round((pkg.bounds?.width || 40) * scale)));
  const height = Math.max(240, Math.min(4000, Math.round((pkg.bounds?.height || 40) * scale)));
  const blocks = (pkg.entities || [])
    .filter((e) => e.type === 'block' || e.type === 'platform')
    .slice(0, 60)
    .map((e) => ({
      x: Math.round((e.x - (e.w || 1) / 2) * scale),
      y: Math.round((e.y - (e.h || 1) / 2) * scale),
      w: Math.max(18, Math.round((e.w || 1) * scale)),
      h: Math.max(18, Math.round((e.h || 1) * scale)),
    }));
  const speed = Math.max(80, Math.min(900, Math.round((pkg.settings?.playerSpeed || 260) * (is3d ? scale * 0.55 : 1))));
  const targetScore = Math.max(3, Math.min(100, Number(pkg.settings?.targetScore) || 15));
  const timeLimitSec = Math.max(30, Math.min(900, Number(pkg.settings?.timeLimit) || 120));
  const orbCount = Math.max(4, Math.min(18, blocks.length > 8 ? 8 : 10));
  return {
    engine: pkg.engine,
    title: pkg.meta?.title || game.title,
    width,
    height,
    blocks,
    speed,
    targetScore,
    timeLimitMs: timeLimitSec * 1000,
    orbCount,
    spawn: {
      x: Math.max(24, Math.min(width - 24, Math.round((pkg.player?.startX ?? width / 2) * scale))),
      y: Math.max(24, Math.min(height - 24, Math.round((pkg.player?.startY ?? height / 2) * scale))),
    },
  };
}

function overlapsBlock(x, y, r, b) {
  const nx = Math.max(b.x, Math.min(x, b.x + b.w));
  const ny = Math.max(b.y, Math.min(y, b.y + b.h));
  return (x - nx) ** 2 + (y - ny) ** 2 < r * r;
}

function blocked(arena, x, y) {
  const r = PLAYER_RADIUS;
  if (x < r || y < r || x > arena.width - r || y > arena.height - r) return true;
  for (const b of arena.blocks) if (overlapsBlock(x, y, r, b)) return true;
  return false;
}

function spawnOrbs(arena, count, avoid = []) {
  const orbs = [];
  let guard = 0;
  while (orbs.length < count && guard < 400) {
    guard += 1;
    const x = 30 + Math.random() * (arena.width - 60);
    const y = 30 + Math.random() * (arena.height - 60);
    if (blocked(arena, x, y)) continue;
    if (avoid.some((p) => Math.hypot(p.x - x, p.y - y) < PLAYER_RADIUS * 3)) continue;
    if (orbs.some((o) => Math.hypot(o.x - x, o.y - y) < 70)) continue;
    orbs.push({ id: `o${Math.random().toString(36).slice(2, 9)}`, x: Math.round(x), y: Math.round(y) });
  }
  return orbs;
}

function roomKey(gameId, code) {
  return `${gameId}:${code}`;
}

function roomSummary(gameId) {
  const list = [];
  for (const room of rooms.values()) {
    if (room.gameId !== gameId || !room.players.size) continue;
    list.push({ code: room.code, players: room.players.size, state: room.state, capacity: MAX_PLAYERS_PER_ROOM });
  }
  return list.sort((a, b) => b.players - a.players);
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg) {
  const text = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.ws.readyState === 1) p.ws.send(text);
  }
}

function snapshot(room, extra = {}) {
  return {
    t: 'snapshot',
    state: room.state,
    tick: room.tick,
    round: room.round,
    remainingMs: room.state === 'playing' ? Math.max(0, room.deadline - now()) : room.state === 'ended' ? room.endAt - now() : 0,
    targetScore: room.arena.targetScore,
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      x: Math.round(p.x),
      y: Math.round(p.y),
      score: p.score,
      self: false,
    })),
    orbs: room.orbs,
    winner: room.winner,
    ...extra,
  };
}

function resetRound(room) {
  room.round += 1;
  room.state = 'playing';
  room.deadline = now() + room.arena.timeLimitMs;
  room.winner = null;
  for (const p of room.players.values()) {
    p.score = 0;
    p.x = room.arena.spawn.x + (Math.random() - 0.5) * 60;
    p.y = room.arena.spawn.y + (Math.random() - 0.5) * 60;
    if (blocked(room.arena, p.x, p.y)) {
      p.x = room.arena.spawn.x;
      p.y = room.arena.spawn.y;
    }
    p.dx = 0;
    p.dy = 0;
  }
  room.orbs = spawnOrbs(room.arena, room.arena.orbCount, [...room.players.values()]);
  broadcast(room, snapshot(room));
}

function endRound(room, winner) {
  room.state = 'ended';
  room.winner = winner ? { id: winner.id, name: winner.name, score: winner.score } : null;
  room.endAt = now() + 4500;
  const ts = now();
  const ranked = [...room.players.values()].sort((a, b) => b.score - a.score);
  for (const p of ranked) {
    if (!p.userId || p.score <= 0) continue;
    try {
      run('INSERT INTO scores (game_id, user_id, score, updated_at) VALUES (?,?,?,?) ON CONFLICT(game_id, user_id) DO UPDATE SET score = MAX(score, excluded.score), updated_at = excluded.updated_at', [
        room.gameId,
        p.userId,
        p.score,
        ts,
      ]);
    } catch {
      /* non-fatal: score persistence must never break live play */
    }
  }
  broadcast(room, snapshot(room, { leaderboard: ranked.slice(0, 8).map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score })) }));
}

function tickRoom(room) {
  if (!room.players.size) return;
  room.tick += 1;
  if (room.state === 'ended') {
    if (now() >= room.endAt) resetRound(room);
    return;
  }
  const ts = now();
  if (room.state === 'playing' && ts >= room.deadline) {
    const best = [...room.players.values()].sort((a, b) => b.score - a.score)[0];
    endRound(room, best && best.score > 0 ? best : null);
    return;
  }
  const dt = TICK_MS / 1000;
  const step = room.arena.speed * dt;
  for (const p of room.players.values()) {
    if (!p.dx && !p.dy) continue;
    const mag = Math.hypot(p.dx, p.dy) || 1;
    const vx = (p.dx / mag) * step;
    const vy = (p.dy / mag) * step;
    const nx = p.x + vx;
    if (!blocked(room.arena, nx, p.y)) p.x = nx;
    const ny = p.y + vy;
    if (!blocked(room.arena, p.x, ny)) p.y = ny;
  }
  if (room.state === 'playing') {
    for (const p of room.players.values()) {
      for (let i = room.orbs.length - 1; i >= 0; i -= 1) {
        const orb = room.orbs[i];
        if (Math.hypot(orb.x - p.x, orb.y - p.y) <= PLAYER_RADIUS + ORB_RADIUS) {
          room.orbs.splice(i, 1);
          p.score += 1;
          if (p.score >= room.arena.targetScore) {
            endRound(room, p);
            return;
          }
        }
      }
    }
    if (room.orbs.length < Math.min(4, room.arena.orbCount)) {
      const fresh = spawnOrbs(room.arena, room.arena.orbCount - room.orbs.length, [...room.players.values()]);
      room.orbs.push(...fresh);
    }
  }
  broadcast(room, snapshot(room));
}

function leaveRoom(room, player) {
  if (!room.players.has(player.id)) return;
  room.players.delete(player.id);
  room.removedAt = room.players.size ? 0 : now();
  broadcast(room, { t: 'leave', id: player.id, name: player.name });
  if (room.players.size) broadcast(room, snapshot(room));
}

function onJoin(ws, state, msg) {
  if (state.player) return send(ws, { t: 'error', message: 'You are already in a room. Leave before joining another.' });
  const slug = cleanText(msg.slug, 60);
  const code = ROOM_RE.test(String(msg.room || 'main')) ? String(msg.room || 'main').toLowerCase() : 'main';
  const game = get('SELECT * FROM games WHERE slug = ?', [slug]);
  if (!game || game.status !== 'published') return send(ws, { t: 'error', code: 'not_found', message: 'That game is not published.' });
  if (!game.multiplayer) return send(ws, { t: 'error', code: 'not_multiplayer', message: 'That game does not have multiplayer enabled.' });
  if (game.engine === 'galatrix') return send(ws, { t: 'error', code: 'galatrix_not_connected', message: 'Galatrix multiplayer rooms are not connected yet.' });
  if (!game.current_version_id) return send(ws, { t: 'error', code: 'no_version', message: 'That game has no playable version.' });
  const version = get('SELECT * FROM game_versions WHERE id = ?', [game.current_version_id]);
  const pkg = version ? parseJson(version.package, null) : null;
  if (!pkg || pkg.mode !== 'arena') {
    return send(ws, { t: 'error', code: 'not_arena', message: 'Only multiplayer arena games support live rooms right now.' });
  }
  const key = roomKey(game.id, code);
  let room = rooms.get(key);
  if (room && room.players.size >= MAX_PLAYERS_PER_ROOM) {
    return send(ws, { t: 'error', code: 'room_full', message: 'That room is full. Try another room code.' });
  }
  if (!room) {
    if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'error', code: 'busy', message: 'All multiplayer rooms are busy. Try again shortly.' });
    room = {
      key,
      gameId: game.id,
      code,
      arena: normalizeArena(game, pkg),
      players: new Map(),
      orbs: [],
      tick: 0,
      round: 0,
      state: 'playing',
      deadline: now() + normalizeArena(game, pkg).timeLimitMs,
      endAt: 0,
      winner: null,
      timer: null,
    };
    rooms.set(key, room);
    room.timer = setInterval(() => tickRoom(room), TICK_MS);
    if (room.timer.unref) room.timer.unref();
    room.arena = normalizeArena(game, pkg);
  }
  const user = state.user;
  const player = {
    id: `p${Math.random().toString(36).slice(2, 10)}`,
    userId: user?.id || null,
    name: user ? user.display_name || user.username : `Guest-${Math.random().toString(36).slice(2, 6)}`,
    avatar: user?.avatar || '🧑‍🚀',
    color: COLORS[room.players.size % COLORS.length],
    x: room.arena.spawn.x,
    y: room.arena.spawn.y,
    score: 0,
    dx: 0,
    dy: 0,
    ws,
  };
  room.players.set(player.id, player);
  room.removedAt = 0;
  state.player = player;
  state.room = room;
  if (!room.orbs.length) room.orbs = spawnOrbs(room.arena, room.arena.orbCount, [...room.players.values()]);
  send(ws, {
    t: 'welcome',
    you: player.id,
    room: room.code,
    state: room.state,
    bounds: { width: room.arena.width, height: room.arena.height },
    blocks: room.arena.blocks,
    targetScore: room.arena.targetScore,
    title: room.arena.title,
    round: room.round,
    players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, x: Math.round(p.x), y: Math.round(p.y), score: p.score })),
  });
  broadcast(room, { t: 'join', player: { id: player.id, name: player.name, avatar: player.avatar, color: player.color } });
  run('UPDATE games SET plays = plays + 1 WHERE id = ?', [game.id]);
  run('INSERT INTO plays_log (game_id, user_id, version_id, created_at) VALUES (?,?,?,?)', [game.id, user?.id || null, version.id, now()]);
  broadcast(room, snapshot(room));
}

export function attachMultiplayer(httpServer) {
  wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  httpServer.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws, req) => {
    const state = { user: null, player: null, room: null, msgWindow: 0, windowStart: now() };
    const token = parseCookies(req)[SESSION_COOKIE];
    if (token) {
      const session = get('SELECT * FROM sessions WHERE token_hash = ?', [sha256(token)]);
      if (session && session.expires_at > now()) state.user = get('SELECT * FROM users WHERE id = ?', [session.user_id]) || null;
    }
    if (state.user && state.user.status === 'suspended') {
      send(ws, { t: 'error', code: 'suspended', message: 'Your account is suspended.' });
      state.user = null;
    }

    ws.on('message', (raw) => {
      const ts = now();
      if (ts - state.windowStart > 1000) {
        state.windowStart = ts;
        state.msgWindow = 0;
      }
      state.msgWindow += 1;
      if (state.msgWindow > 90) return;
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return send(ws, { t: 'error', message: 'Malformed message.' });
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'join') {
        try {
          onJoin(ws, state, msg);
        } catch (err) {
          send(ws, { t: 'error', code: 'join_failed', message: 'Could not join that room right now.' });
        }
        return;
      }
      if (!state.player || !state.room) return send(ws, { t: 'error', code: 'not_joined', message: 'Join a room first.' });
      if (msg.t === 'input') {
        const dx = Number(msg.dx);
        const dy = Number(msg.dy);
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
        state.player.dx = Math.max(-1, Math.min(1, dx));
        state.player.dy = Math.max(-1, Math.min(1, dy));
        return;
      }
      if (msg.t === 'chat') {
        const body = cleanText(msg.body, 160);
        if (!body) return;
        broadcast(state.room, { t: 'chat', from: state.player.id, name: state.player.name, color: state.player.color, body, at: now() });
        return;
      }
      if (msg.t === 'leave') {
        leaveRoom(state.room, state.player);
        state.player = null;
        state.room = null;
        send(ws, { t: 'left' });
      }
    });

    ws.on('close', () => {
      if (state.room && state.player) leaveRoom(state.room, state.player);
      state.player = null;
      state.room = null;
    });
    ws.on('error', () => {
      /* closing errors are handled by the close event */
    });
    send(ws, { t: 'hello', authenticated: Boolean(state.user), user: state.user ? { username: state.user.username, displayName: state.user.display_name } : null });
  });

  const janitor = setInterval(() => {
    for (const [key, room] of rooms.entries()) {
      if (room.players.size === 0 && room.removedAt && now() - room.removedAt > 30000) {
        clearInterval(room.timer);
        rooms.delete(key);
      }
    }
  }, 15000);
  if (janitor.unref) janitor.unref();
  return wss;
}

export function closeMultiplayer() {
  for (const room of rooms.values()) clearInterval(room.timer);
  rooms.clear();
  if (wss) wss.close();
}

/** Express handler: live room listing for a game slug. */
export function roomsSummary(req, res) {
  const game = get('SELECT id, slug, multiplayer, status FROM games WHERE slug = ?', [String(req.params.slug || '')]);
  if (!game) return res.json({ rooms: [], multiplayer: false });
  res.json({ rooms: roomSummary(game.id), multiplayer: Boolean(game.multiplayer), capacity: MAX_PLAYERS_PER_ROOM });
}
