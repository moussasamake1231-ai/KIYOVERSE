/** KIYOPKG/1 runtime types shared by the 2D and 3D client engines. */
export type EntityType = 'platform' | 'block' | 'coin' | 'hazard' | 'jumpPad' | 'goal' | 'decor';
export type EngineKind = 'kiyo-2d' | 'kiyo-3d' | 'galatrix';
export type GameMode = 'platformer' | 'runner' | 'collect' | 'arena';

export interface PkgEntity {
  id: string;
  type: EntityType;
  x: number;
  y: number;
  w: number;
  h: number;
  color?: string;
  emoji?: string;
  motion?: { axis: 'x' | 'y'; distance: number; speed: number; phase: number } | null;
}

export interface PkgTheme {
  name: string;
  sky: string;
  horizon: string;
  ground: string;
  accent: string;
  fog: string;
  coin: string;
  hazard: string;
}

export interface PkgSettings {
  gravity: number;
  playerSpeed: number;
  jump: number;
  targetScore: number;
  timeLimit: number;
  lives: number;
  multiplayer: boolean;
  maxPlayers: number;
  theme: Partial<PkgTheme>;
}

export interface PkgPlayer {
  w: number;
  h: number;
  color: string;
  emoji: string;
  startX: number;
  startY: number;
}

export interface PkgAnimation {
  target: string;
  property: string;
  duration: number;
  amplitude: number;
}

export interface KiyoPackage {
  format: string;
  engine: EngineKind;
  mode: GameMode;
  settings: PkgSettings;
  player: PkgPlayer;
  entities: PkgEntity[];
  animation: PkgAnimation[];
  bounds: { width: number; height: number };
  galatrix?: any;
  meta?: any;
}

export const FALLBACK_THEME: PkgTheme = {
  name: 'midnight',
  sky: '#0a0f2a',
  horizon: '#2a1e5c',
  ground: '#16204a',
  accent: '#5ef2ff',
  fog: '#0a0f2a',
  coin: '#ffd166',
  hazard: '#ff4d6d',
};

/** Fills in defaults so a stored package can never crash a renderer. */
export function normalizePackage(raw: any): KiyoPackage {
  const p = raw && typeof raw === 'object' ? raw : {};
  const s = p.settings && typeof p.settings === 'object' ? p.settings : {};
  const pl = p.player && typeof p.player === 'object' ? p.player : {};
  const b = p.bounds && typeof p.bounds === 'object' ? p.bounds : {};
  const is3d = p.engine === 'kiyo-3d';
  return {
    format: typeof p.format === 'string' ? p.format : 'kiyopkg/1',
    engine: is3d ? 'kiyo-3d' : p.engine === 'galatrix' ? 'galatrix' : 'kiyo-2d',
    mode: ['platformer', 'runner', 'collect', 'arena'].includes(p.mode) ? p.mode : 'platformer',
    settings: {
      gravity: Number.isFinite(s.gravity) ? s.gravity : is3d ? 42 : 1800,
      playerSpeed: Number.isFinite(s.playerSpeed) ? s.playerSpeed : is3d ? 9 : 320,
      jump: Number.isFinite(s.jump) ? s.jump : is3d ? 15 : 640,
      targetScore: Number.isFinite(s.targetScore) ? s.targetScore : 10,
      timeLimit: Number.isFinite(s.timeLimit) ? s.timeLimit : 0,
      lives: Number.isFinite(s.lives) ? s.lives : 3,
      multiplayer: !!s.multiplayer,
      maxPlayers: Number.isFinite(s.maxPlayers) ? s.maxPlayers : 8,
      theme: { ...FALLBACK_THEME, ...(s.theme && typeof s.theme === 'object' ? s.theme : {}) },
    },
    player: {
      w: Number.isFinite(pl.w) ? pl.w : is3d ? 1.2 : 42,
      h: Number.isFinite(pl.h) ? pl.h : is3d ? 1.8 : 54,
      color: typeof pl.color === 'string' && pl.color ? pl.color : FALLBACK_THEME.accent,
      emoji: typeof pl.emoji === 'string' ? pl.emoji : '🧑‍🚀',
      startX: Number.isFinite(pl.startX) ? pl.startX : 120,
      startY: Number.isFinite(pl.startY) ? pl.startY : (Number.isFinite(b.height) ? b.height - 120 : 600),
    },
    entities: Array.isArray(p.entities) ? (p.entities as PkgEntity[]) : [],
    animation: Array.isArray(p.animation) ? p.animation : [],
    bounds: {
      width: Number.isFinite(b.width) ? b.width : is3d ? 48 : 1600,
      height: Number.isFinite(b.height) ? b.height : is3d ? 27 : 900,
    },
    galatrix: p.galatrix,
    meta: p.meta,
  };
}

/** HUD snapshot emitted by every runtime. */
export interface HudState {
  status: 'ready' | 'playing' | 'paused' | 'won' | 'lost';
  score: number;
  collected: number;
  totalCollectibles: number;
  lives: number;
  timeLeft: number | null;
  progress: number;
  message?: string;
}

export interface RuntimeOptions {
  muted?: boolean;
  onHud: (hud: HudState) => void;
  onEnd?: (result: { won: boolean; score: number }) => void;
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
}

export interface Runtime2D {
  start: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  destroy: () => void;
  setInput: (patch: Partial<InputState>) => void;
  resize: () => void;
}
