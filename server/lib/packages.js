/**
 * KIYOPKG/1 — the KIYOVERSE game package format.
 *
 * A package is a self-contained JSON document describing a playable game for the
 * built-in runtimes (`kiyo-2d` canvas engine, `kiyo-3d` WebGL engine). The same
 * format is the interchange boundary for external engines such as Galatrix
 * (see docs/GALATRIX.md); Galatrix packages carry an extra `galatrix` manifest and
 * are stored/validated here but are not executed until the runtime is connected.
 */

export const ENGINES = ['kiyo-2d', 'kiyo-3d', 'galatrix'];
export const RUNTIME_ENGINES = ['kiyo-2d', 'kiyo-3d'];
export const MODES = ['platformer', 'runner', 'collect', 'arena'];
export const ENTITY_TYPES = ['platform', 'block', 'coin', 'hazard', 'jumpPad', 'goal', 'decor'];
export const MAX_ENTITIES = 400;
export const MAX_PACKAGE_BYTES = 200_000;

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const ENTITY_ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;

const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const hex = (v, fallback) => (typeof v === 'string' && HEX_RE.test(v) ? v : fallback);
const shortText = (v, max, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);

export function defaultTheme() {
  return { name: 'neon', sky: '#070a17', horizon: '#141b3d', ground: '#243065', accent: '#5ef2ff', fog: '#0a1030', coin: '#ffd166', hazard: '#ff4d6d' };
}

export function emptyPackage(engine = 'kiyo-2d') {
  const is3d = engine === 'kiyo-3d';
  return {
    format: 'kiyopkg/1',
    engine,
    mode: is3d ? 'collect' : 'platformer',
    settings: {
      gravity: is3d ? 22 : 1800,
      playerSpeed: is3d ? 7 : 280,
      jump: is3d ? 8.5 : 640,
      targetScore: 5,
      timeLimit: 0,
      lives: 3,
      multiplayer: false,
      maxPlayers: 8,
      theme: defaultTheme(),
    },
    player: { w: is3d ? 1 : 30, h: is3d ? 1 : 30, color: '#5ef2ff', emoji: '🙂', startX: is3d ? 20 : 80, startY: is3d ? 20 : 560 },
    entities: [],
    animation: [{ target: 'player', property: 'squash', duration: 260, amplitude: 0.12 }],
    bounds: { width: is3d ? 40 : 1600, height: is3d ? 40 : 720 },
  };
}

/** Validates and normalizes an untrusted package. Returns { ok, errors, value }. */
export function validatePackage(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Package must be a JSON object.'], value: null };
  }
  const engine = input.engine;
  if (!ENGINES.includes(engine)) errors.push(`engine must be one of ${ENGINES.join(', ')}.`);
  if (engine === 'galatrix') return validateGalatrixPackage(input);
  const is3d = engine === 'kiyo-3d';
  const base = emptyPackage(engine === 'kiyo-3d' ? 'kiyo-3d' : 'kiyo-2d');
  const mode = MODES.includes(input.mode) ? input.mode : base.mode;
  if (is3d && mode !== 'collect') errors.push('kiyo-3d packages currently support the "collect" mode.');
  if (!is3d && mode === 'collect' && input.multiplayer) errors.push('Multiplayer is only supported in the "arena" mode.');

  const rawSettings = input.settings && typeof input.settings === 'object' ? input.settings : {};
  const rawPlayer = input.player && typeof input.player === 'object' ? input.player : {};
  const rawBounds = input.bounds && typeof input.bounds === 'object' ? input.bounds : {};
  const rawTheme = rawSettings.theme && typeof rawSettings.theme === 'object' ? rawSettings.theme : {};

  const boundsMax = is3d ? 200 : 20000;
  const bounds = {
    width: Number.isFinite(num(rawBounds.width)) ? clamp(num(rawBounds.width), 8, boundsMax) : base.bounds.width,
    height: Number.isFinite(num(rawBounds.height)) ? clamp(num(rawBounds.height), 8, boundsMax) : base.bounds.height,
  };

  const settings = {
    gravity: clamp(Number.isFinite(num(rawSettings.gravity)) ? num(rawSettings.gravity) : base.settings.gravity, is3d ? 0 : 0, is3d ? 80 : 6000),
    playerSpeed: clamp(Number.isFinite(num(rawSettings.playerSpeed)) ? num(rawSettings.playerSpeed) : base.settings.playerSpeed, is3d ? 1 : 40, is3d ? 30 : 1200),
    jump: clamp(Number.isFinite(num(rawSettings.jump)) ? num(rawSettings.jump) : base.settings.jump, is3d ? 0 : 0, is3d ? 30 : 2200),
    targetScore: clamp(Math.round(Number.isFinite(num(rawSettings.targetScore)) ? num(rawSettings.targetScore) : base.settings.targetScore), 0, 1000),
    timeLimit: clamp(Math.round(Number.isFinite(num(rawSettings.timeLimit)) ? num(rawSettings.timeLimit) : 0), 0, 7200),
    lives: clamp(Math.round(Number.isFinite(num(rawSettings.lives)) ? num(rawSettings.lives) : base.settings.lives), 1, 9),
    multiplayer: mode === 'arena' || rawSettings.multiplayer === true,
    maxPlayers: clamp(Math.round(Number.isFinite(num(rawSettings.maxPlayers)) ? num(rawSettings.maxPlayers) : 8), 2, 24),
    theme: {
      name: shortText(rawTheme.name, 40, base.settings.theme.name) || base.settings.theme.name,
      sky: hex(rawTheme.sky, base.settings.theme.sky),
      horizon: hex(rawTheme.horizon, base.settings.theme.horizon),
      ground: hex(rawTheme.ground, base.settings.theme.ground),
      accent: hex(rawTheme.accent, base.settings.theme.accent),
      fog: hex(rawTheme.fog, base.settings.theme.fog),
      coin: hex(rawTheme.coin, base.settings.theme.coin),
      hazard: hex(rawTheme.hazard, base.settings.theme.hazard),
    },
  };
  if (settings.multiplayer && mode !== 'arena') settings.multiplayer = false;
  if (mode === 'arena') settings.multiplayer = true;

  const player = {
    w: clamp(Number.isFinite(num(rawPlayer.w)) ? num(rawPlayer.w) : base.player.w, is3d ? 0.4 : 10, is3d ? 4 : 200),
    h: clamp(Number.isFinite(num(rawPlayer.h)) ? num(rawPlayer.h) : base.player.h, is3d ? 0.4 : 10, is3d ? 4 : 200),
    color: hex(rawPlayer.color, base.player.color),
    emoji: shortText(rawPlayer.emoji, 8, base.player.emoji) || base.player.emoji,
    startX: Number.isFinite(num(rawPlayer.startX)) ? clamp(num(rawPlayer.startX), 0, bounds.width) : base.player.startX,
    startY: Number.isFinite(num(rawPlayer.startY)) ? clamp(num(rawPlayer.startY), 0, bounds.height) : base.player.startY,
  };

  const rawEntities = Array.isArray(input.entities) ? input.entities : [];
  if (rawEntities.length > MAX_ENTITIES) errors.push(`A package can contain at most ${MAX_ENTITIES} entities.`);
  const entities = [];
  const seenIds = new Set();
  rawEntities.slice(0, MAX_ENTITIES).forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') {
      errors.push(`Entity #${index + 1} is not an object.`);
      return;
    }
    const type = ENTITY_TYPES.includes(raw.type) ? raw.type : null;
    if (!type) {
      errors.push(`Entity #${index + 1} has an unknown type.`);
      return;
    }
    if (![raw.x, raw.y, raw.w, raw.h].every((v) => Number.isFinite(num(v)))) {
      errors.push(`Entity #${index + 1} needs numeric x, y, w and h.`);
      return;
    }
    let entityId = typeof raw.id === 'string' && ENTITY_ID_RE.test(raw.id) ? raw.id : `${type}-${index}`;
    while (seenIds.has(entityId)) entityId = `${entityId}-${index}`;
    seenIds.add(entityId);
    const entity = {
      id: entityId,
      type,
      x: clamp(num(raw.x), -bounds.width, bounds.width * 2),
      y: clamp(num(raw.y), -bounds.height, bounds.height * 2),
      w: clamp(num(raw.w), is3d ? 0.2 : 4, is3d ? 60 : 4000),
      h: clamp(num(raw.h), is3d ? 0.2 : 4, is3d ? 60 : 4000),
      color: hex(raw.color, ''),
      emoji: shortText(raw.emoji, 8, ''),
      motion: null,
    };
    if (raw.motion && typeof raw.motion === 'object' && !is3d) {
      const axis = raw.motion.axis === 'y' ? 'y' : 'x';
      const distance = clamp(Number.isFinite(num(raw.motion.distance)) ? num(raw.motion.distance) : 0, 0, 2000);
      const speed = clamp(Number.isFinite(num(raw.motion.speed)) ? num(raw.motion.speed) : 0, 1, 2000);
      if (distance > 0) entity.motion = { axis, distance, speed, phase: clamp(Number.isFinite(num(raw.motion.phase)) ? num(raw.motion.phase) : 0, 0, 1) };
    }
    entities.push(entity);
  });

  const rawAnim = Array.isArray(input.animation) ? input.animation : [];
  const animProps = ['squash', 'bob', 'spin', 'pulse'];
  const animation = rawAnim.slice(0, 24).map((raw, i) => ({
    target: shortText(raw && raw.target, 40, 'player') || 'player',
    property: raw && animProps.includes(raw.property) ? raw.property : 'squash',
    duration: clamp(Number.isFinite(num(raw && raw.duration)) ? num(raw.duration) : 400, 40, 6000),
    amplitude: clamp(Number.isFinite(num(raw && raw.amplitude)) ? num(raw.amplitude) : 0.1, 0.01, 2),
    __i: i,
  })).map(({ __i, ...rest }) => rest);

  if (entities.length === 0) errors.push('A game needs at least one entity (platform, block, coin or goal).');
  if (mode === 'arena') {
    const blocks = entities.filter((e) => e.type === 'block' || e.type === 'platform');
    if (blocks.length === 0) errors.push('Arena games need at least one block for cover.');
  }

  const value = {
    format: 'kiyopkg/1',
    engine: is3d ? 'kiyo-3d' : 'kiyo-2d',
    mode,
    settings,
    player,
    entities,
    animation,
    bounds,
  };
  return { ok: errors.length === 0, errors, value };
}

/** Galatrix packages are stored as opaque engine manifests until the runtime is connected. */
function validateGalatrixPackage(input) {
  const errors = [];
  const manifest = input.galatrix;
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, errors: ['A galatrix package must include a "galatrix" manifest object.'], value: null };
  }
  if (typeof manifest.entry !== 'string' || !manifest.entry.trim()) errors.push('galatrix.entry (bundle path) is required.');
  if (typeof manifest.bundleVersion !== 'string' || !manifest.bundleVersion.trim()) {
    errors.push('galatrix.bundleVersion is required.');
  }
  if (errors.length) return { ok: false, errors, value: null };
  const value = {
    format: 'kiyopkg/1',
    engine: 'galatrix',
    mode: 'external',
    galatrix: {
      entry: manifest.entry.slice(0, 200),
      bundleVersion: manifest.bundleVersion.slice(0, 40),
      entryScene: shortText(manifest.entryScene, 80, ''),
      checksum: shortText(manifest.checksum, 128, ''),
      assets: Array.isArray(manifest.assets) ? manifest.assets.slice(0, 200).map((a) => shortText(a, 200)) : [],
    },
    bounds: { width: 0, height: 0 },
    entities: [],
  };
  return { ok: true, errors: [], value };
}

export function packageSummary(pkg) {
  if (!pkg) return null;
  const entities = Array.isArray(pkg.entities) ? pkg.entities : [];
  return {
    format: pkg.format,
    engine: pkg.engine,
    mode: pkg.mode,
    entities: entities.length,
    coins: entities.filter((e) => e.type === 'coin').length,
    hazards: entities.filter((e) => e.type === 'hazard').length,
    multiplayer: Boolean(pkg.settings && pkg.settings.multiplayer),
    theme: pkg.settings && pkg.settings.theme ? pkg.settings.theme.name : 'neon',
  };
}
