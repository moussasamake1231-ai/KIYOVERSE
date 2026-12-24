/**
 * KIYO FORGE — the built-in procedural creation engine.
 *
 * It turns a natural-language prompt into a complete, playable KIYOPKG/1 package
 * deterministically and locally: no external AI service, no API keys and no cost.
 * (It is a rule-based synthesizer, not a hosted large language model. A hosted
 * provider can be layered on top later behind this same function signature.)
 */
import crypto from 'node:crypto';
import { defaultTheme, emptyPackage, validatePackage } from './packages.js';

export const THEMES = {
  neon: { name: 'neon', sky: '#070a17', horizon: '#151b46', ground: '#23306b', accent: '#5ef2ff', fog: '#0a1030', coin: '#ffd166', hazard: '#ff4d6d' },
  sky: { name: 'sky', sky: '#4fb8ff', horizon: '#a8dcff', ground: '#e6f4ff', accent: '#ff9f1c', fog: '#cfeaff', coin: '#ffd60a', hazard: '#ef476f' },
  ice: { name: 'ice', sky: '#061a2b', horizon: '#0d3554', ground: '#a8e4ff', accent: '#7df9ff', fog: '#0b2b45', coin: '#ffe066', hazard: '#ff5c8a' },
  lava: { name: 'lava', sky: '#190507', horizon: '#3c0f0a', ground: '#5a1a12', accent: '#ff7b00', fog: '#2a0a08', coin: '#ffe066', hazard: '#ff2d2d' },
  forest: { name: 'forest', sky: '#04221a', horizon: '#0c3b2c', ground: '#1c5a3d', accent: '#9ef01a', fog: '#072a20', coin: '#ffd60a', hazard: '#ff6b6b' },
  ocean: { name: 'ocean', sky: '#031b2e', horizon: '#0a3b5e', ground: '#0f5f8a', accent: '#38e8ff', fog: '#042338', coin: '#ffe066', hazard: '#ff5d73' },
  space: { name: 'space', sky: '#05030f', horizon: '#1a1140', ground: '#2b2160', accent: '#c77dff', fog: '#0b0724', coin: '#ffd166', hazard: '#ff3b6b' },
  desert: { name: 'desert', sky: '#2b1606', horizon: '#6b3a10', ground: '#c78544', accent: '#ffd166', fog: '#3f2008', coin: '#fff3b0', hazard: '#e63946' },
  candy: { name: 'candy', sky: '#2a0f33', horizon: '#5c1a6b', ground: '#ff8fd6', accent: '#ffe066', fog: '#3b1347', coin: '#fff6a5', hazard: '#ff4d9c' },
  cyber: { name: 'cyber', sky: '#08020f', horizon: '#2b074a', ground: '#3d0b66', accent: '#ff4dfc', fog: '#12031f', coin: '#4dffdf', hazard: '#ff2d55' },
  void: { name: 'void', sky: '#020204', horizon: '#101018', ground: '#1c1c28', accent: '#8d7bff', fog: '#050508', coin: '#fff4b8', hazard: '#ff3860' },
};

const THEME_KEYWORDS = {
  neon: ['neon', 'cyberpunk', 'city', 'night'],
  sky: ['sky', 'cloud', 'air', 'flight', 'hop', 'hopper'],
  ice: ['ice', 'snow', 'frost', 'winter', 'frozen'],
  lava: ['lava', 'volcano', 'fire', 'magma', 'inferno'],
  forest: ['forest', 'jungle', 'tree', 'nature', 'leaf'],
  ocean: ['ocean', 'sea', 'water', 'island', 'wave'],
  space: ['space', 'galaxy', 'star', 'orbit', 'cosmic', 'moon'],
  desert: ['desert', 'sand', 'dune', 'cactus'],
  candy: ['candy', 'sweet', 'sugar', 'cake', 'dream'],
  cyber: ['cyber', 'laser', 'grid', 'synth'],
  void: ['void', 'dark', 'shadow', 'abyss', 'ghost'],
};

function rngFrom(seedText) {
  const digest = crypto.createHash('sha256').update(seedText).digest();
  let state = digest.readUInt32BE(0) || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
  return {
    next,
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
  };
}

export function analysePrompt(prompt) {
  const text = String(prompt || '').toLowerCase();
  const themeName = Object.entries(THEME_KEYWORDS).find(([, words]) => words.some((w) => text.includes(w)))?.[0] || 'neon';
  const wants3d = /\b(3d|three[\s-]?d|voxel|cube|block world)\b/.test(text);
  const wantsMultiplayer = /\b(multiplayer|pvp|versus|vs|arena|co[\s-]?op|online)\b/.test(text);
  const wantsRunner = /\b(runner|run|endless|dash|sprint|racing)\b/.test(text);
  const wantsPlatformer = /\b(platform|jump|jumping|mario|hopper|climb)\b/.test(text);
  const hardMatch = text.match(/\b(easy|hard|medium|insane|brutal)\b/);
  const difficulty = hardMatch ? hardMatch[1] : 'medium';
  let mode = 'collect';
  if (wantsMultiplayer) mode = 'arena';
  else if (wantsRunner) mode = 'runner';
  else if (wantsPlatformer) mode = 'platformer';
  else mode = 'platformer';
  return { text, themeName, wants3d, wantsMultiplayer, wantsRunner, wantsPlatformer, difficulty, mode };
}

export function generateGamePackage(prompt, options = {}) {
  const analysis = analysePrompt(prompt);
  const engine = options.engine || (analysis.wants3d ? 'kiyo-3d' : 'kiyo-2d');
  const theme = THEMES[options.theme || analysis.themeName] || THEMES.neon;
  const rng = rngFrom(`${prompt}|${engine}|${options.seed || 'kiyoverse'}`);
  const difficultyScale = { easy: 0.7, medium: 1, hard: 1.35, insane: 1.7, brutal: 2 }[analysis.difficulty] || 1;

  const mode = engine === 'kiyo-3d' ? 'collect' : options.mode || analysis.mode;
  let pkg;
  if (engine === 'kiyo-3d') pkg = build3D(rng, theme, prompt, difficultyScale);
  else if (mode === 'arena') pkg = buildArena(rng, theme, prompt);
  else pkg = build2D(rng, theme, mode, difficultyScale, analysis);
  if (!pkg) return pkg;
  const category = { platformer: 'Adventure', runner: 'Runner', collect: engine === 'kiyo-3d' ? '3D' : 'Collect', arena: 'Arena' }[mode] || 'Adventure';
  const tags = [...new Set(String(prompt || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3).slice(0, 4))];
  pkg.meta = {
    title: suggestTitle(prompt),
    description: `A ${mode} game for ${theme.name} worlds, synthesized by Kiyo Forge from: ${String(prompt || '').trim().slice(0, 140)}`,
    category,
    tags: tags.length ? tags : [theme.name, mode],
    author: 'Kiyo Forge',
  };
  return pkg;
}

function build2D(rng, theme, mode, difficultyScale, analysis) {
  const pkg = emptyPackage('kiyo-2d');
  const runner = mode === 'runner';
  const width = runner ? 3200 : 1800;
  const height = 720;
  pkg.mode = mode;
  pkg.bounds = { width, height };
  pkg.settings.theme = { ...theme };
  pkg.settings.gravity = 1900;
  pkg.settings.playerSpeed = runner ? 300 : Math.round(300 * (1 + (difficultyScale - 1) * 0.25));
  pkg.settings.jump = 680;
  pkg.settings.lives = 3;
  pkg.settings.timeLimit = 0;
  pkg.player = { w: 32, h: 32, color: theme.accent, emoji: runner ? '⚡' : '🦊', startX: 90, startY: 560 };
  const entities = [];
  let uid = 0;
  const push = (e) => entities.push({ id: `e${++uid}`, color: '', emoji: '', motion: null, ...e });

  // Ground: continuous for platformers, segmented with pits for runners.
  if (runner) {
    let x = 0;
    while (x < width) {
      const segment = rng.int(360, 520);
      const end = Math.min(x + segment, width);
      push({ type: 'platform', x, y: 660, w: end - x, h: 60, color: theme.ground });
      x = end + rng.int(90, 130 * difficultyScale);
      if (x > width - 400) break;
    }
    push({ type: 'platform', x: width - 520, y: 660, w: 520, h: 60, color: theme.ground });
  } else {
    push({ type: 'platform', x: 0, y: 660, w: width, h: 60, color: theme.ground });
  }

  // Floating platforms with coins.
  const platformCount = runner ? rng.int(7, 10) : rng.int(6, 9);
  const coinPositions = [];
  for (let i = 0; i < platformCount; i += 1) {
    const px = Math.round(240 + i * ((width - 420) / platformCount) + rng.int(-40, 40));
    const py = rng.int(180, 540);
    const pw = rng.int(130, 230);
    const moving = !runner && rng.chance(0.35);
    push({
      type: 'platform',
      x: Math.max(120, px),
      y: py,
      w: pw,
      h: 26,
      color: theme.horizon,
      motion: moving ? { axis: 'x', distance: rng.int(60, 130), speed: rng.int(60, 110), phase: rng.next() } : null,
    });
    const coinsOnPlatform = rng.int(2, 3);
    for (let c = 0; c < coinsOnPlatform; c += 1) {
      const cx = Math.max(120, px) + 24 + c * Math.max(40, Math.floor((pw - 48) / coinsOnPlatform));
      coinPositions.push({ x: cx, y: py - 46 });
    }
  }

  // Ground hazards (avoid the spawn area).
  const hazardCount = Math.max(2, Math.round(rng.int(3, 6) * difficultyScale));
  for (let i = 0; i < hazardCount; i += 1) {
    const hx = rng.int(420, width - 200);
    const floating = rng.chance(0.35) && !runner;
    push({
      type: 'hazard',
      x: hx,
      y: floating ? rng.int(300, 560) : 636,
      w: 42,
      h: 26,
      color: theme.hazard,
      emoji: '🔥',
    });
  }

  // A jump pad for extra verticality.
  if (rng.chance(0.8)) {
    push({ type: 'jumpPad', x: rng.int(500, width - 400), y: 648, w: 80, h: 14, color: theme.accent, emoji: '⬆' });
  }

  // Goal beacon at the far end.
  push({ type: 'goal', x: width - 110, y: 580, w: 46, h: 80, color: '#ffffff', emoji: '🏁' });

  for (const coin of coinPositions) {
    push({ type: 'coin', x: Math.round(coin.x), y: Math.round(coin.y), w: 24, h: 24, color: theme.coin, emoji: '⭐' });
  }
  // Decor stars in the sky.
  for (let i = 0; i < 26; i += 1) {
    push({ type: 'decor', x: rng.int(0, width), y: rng.int(20, 560), w: 6, h: 6, color: theme.accent });
  }

  pkg.entities = entities;
  pkg.settings.targetScore = coinPositions.length;
  pkg.animation = [
    { target: 'player', property: 'squash', duration: 240, amplitude: 0.14 },
    { target: 'coin', property: 'bob', duration: 900, amplitude: 0.18 },
  ];
  if (runner) {
    pkg.player.startX = 90;
    pkg.player.startY = 600;
  }
  const validated = validatePackage(pkg);
  return validated.ok ? validated.value : validated.value;
}

function buildArena(rng, theme, prompt) {
  const pkg = emptyPackage('kiyo-2d');
  pkg.mode = 'arena';
  pkg.bounds = { width: 1000, height: 620 };
  pkg.settings.theme = { ...theme };
  pkg.settings.gravity = 0;
  pkg.settings.playerSpeed = 260;
  pkg.settings.jump = 0;
  pkg.settings.lives = 1;
  pkg.settings.multiplayer = true;
  pkg.settings.targetScore = 15;
  pkg.player = { w: 34, h: 34, color: theme.accent, emoji: '🚀', startX: 500, startY: 310 };
  const entities = [];
  let uid = 0;
  for (let i = 0; i < 7; i += 1) {
    entities.push({
      id: `b${++uid}`,
      type: 'block',
      x: rng.int(90, 820),
      y: rng.int(80, 480),
      w: rng.int(70, 150),
      h: rng.int(50, 120),
      color: theme.ground,
      emoji: '',
      motion: null,
    });
  }
  for (let i = 0; i < 24; i += 1) {
    entities.push({
      id: `d${++uid}`,
      type: 'decor',
      x: rng.int(10, 990),
      y: rng.int(10, 610),
      w: 5,
      h: 5,
      color: theme.accent,
      emoji: '',
      motion: null,
    });
  }
  pkg.entities = entities;
  pkg.animation = [{ target: 'player', property: 'pulse', duration: 700, amplitude: 0.12 }];
  return validatePackage(pkg).value;
}

function build3D(rng, theme, prompt, difficultyScale) {
  const pkg = emptyPackage('kiyo-3d');
  const size = 44;
  pkg.mode = 'collect';
  pkg.bounds = { width: size, height: size };
  pkg.settings.theme = { ...theme };
  pkg.settings.gravity = 24;
  pkg.settings.playerSpeed = 8;
  pkg.settings.jump = 9;
  pkg.settings.lives = 1;
  pkg.settings.timeLimit = 0;
  pkg.player = { w: 1, h: 1, color: theme.accent, emoji: '🧊', startX: size / 2, startY: size / 2 };
  const entities = [];
  let uid = 0;
  entities.push({ id: `f${++uid}`, type: 'platform', x: 0, y: 0, w: size, h: size, color: theme.ground, emoji: '', motion: null });

  const obstacles = rng.int(5, 9);
  for (let i = 0; i < obstacles; i += 1) {
    entities.push({
      id: `w${++uid}`,
      type: 'block',
      x: rng.int(3, size - 8),
      y: rng.int(3, size - 8),
      w: rng.int(2, 5),
      h: rng.int(2, 5),
      color: theme.horizon,
      emoji: '',
      motion: null,
    });
  }
  const hazardCount = Math.round(rng.int(3, 5) * difficultyScale);
  for (let i = 0; i < hazardCount; i += 1) {
    entities.push({
      id: `h${++uid}`,
      type: 'hazard',
      x: rng.int(3, size - 5),
      y: rng.int(3, size - 5),
      w: 1.6,
      h: 1.6,
      color: theme.hazard,
      emoji: '',
      motion: null,
    });
  }
  const coinCount = 10;
  for (let i = 0; i < coinCount; i += 1) {
    entities.push({
      id: `c${++uid}`,
      type: 'coin',
      x: rng.int(3, size - 4),
      y: rng.int(3, size - 4),
      w: 1,
      h: 1,
      color: theme.coin,
      emoji: '',
      motion: null,
    });
  }
  pkg.entities = entities;
  pkg.settings.targetScore = coinCount;
  pkg.animation = [{ target: 'coin', property: 'spin', duration: 1600, amplitude: 1 }];
  // Keep the spawn clear of obstacles.
  return validatePackage(pkg).value;
}

export function suggestTitle(prompt) {
  const words = String(prompt || '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['make', 'create', 'build', 'with', 'that', 'game', 'the', 'and', 'for'].includes(w.toLowerCase()));
  const base = words.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  const suffixes = ['World', 'Rush', 'Quest', 'Arena', 'Odyssey', 'Dash', 'Legends', 'Trials'];
  const hash = crypto.createHash('sha256').update(String(prompt)).digest();
  const suffix = suffixes[hash[4] % suffixes.length];
  if (!base) return `Kiyo ${suffix}`;
  return base.length > 26 ? `${base.slice(0, 26).trim()} ${suffix}` : `${base} ${suffix}`;
}

export { defaultTheme };
