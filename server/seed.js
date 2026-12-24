/** First-run seed: official KIYOVERSE showcase games built by Kiyo Forge. */
import crypto from 'node:crypto';
import { get, run, tx } from './db.js';
import { hashPassword } from './auth.js';
import { generateGamePackage } from './lib/generator.js';
import { defaultCover } from './lib/views.js';
import { id, now, slugify, uniqueSlug } from './lib/util.js';

const SHOWCASE = [
  {
    title: 'Neon Skyway',
    prompt: 'Neon platformer adventure: jump over hazards, ride moving platforms and collect neon coins',
    engine: 'kiyo-2d',
    category: 'Obstacle',
    theme: 'neon',
    tags: ['platformer', 'neon', 'jump'],
    featured: 1,
    description:
      'Leap across the moving skyway, dodge red hazards and collect every neon coin. Three lives, one goal: reach the beacon.',
    pass: { name: 'Skyway Supporter', price: 120, description: 'Show your support for Neon Skyway.', perk: 'Supporter badge on the Skyway game page' },
  },
  {
    title: 'Voxel Starfarer',
    prompt: '3D space voxel collector: explore the cube field and gather glowing crystals while avoiding hazards',
    engine: 'kiyo-3d',
    category: '3D',
    theme: 'space',
    tags: ['3d', 'collect', 'space'],
    featured: 1,
    description:
      'A real-time 3D WebGL collecting run. Orbit the starfield, grab every crystal and finish the run on a single life.',
    pass: { name: 'Starfarer Supporter', price: 150, description: 'Support the builders of Voxel Starfarer.', perk: 'Supporter badge on the Starfarer game page' },
  },
  {
    title: 'Prism Arena',
    prompt: 'Multiplayer neon pvp arena: race rivals to grab energy orbs, dodge blocks and top the scoreboard',
    engine: 'kiyo-2d',
    category: 'Arena',
    theme: 'neon',
    tags: ['multiplayer', 'arena', 'pvp'],
    featured: 1,
    description:
      'Live multiplayer orb rush. Join a shared room, outmanoeuvre other players and be first to reach 15 orbs.',
    pass: { name: 'Arena Champion', price: 90, description: 'Support the Arena and stand out on the game page.', perk: 'Supporter badge on the Arena game page' },
  },
  {
    title: 'Sunset Circuit',
    prompt: 'Endless sunset runner: sprint and leap over hazards across a golden horizon for distance',
    engine: 'kiyo-2d',
    category: 'Runner',
    theme: 'sunset',
    tags: ['runner', 'endless', 'sunset'],
    featured: 0,
    description: 'An endless golden-hour sprint. Keep moving, time your jumps, and chase your best distance.',
  },
  {
    title: 'Canopy Climb',
    prompt: 'Forest block jumping puzzle: climb platforms and collect emeralds up the canopy',
    engine: 'kiyo-2d',
    category: 'Adventure',
    theme: 'forest',
    tags: ['platformer', 'forest', 'puzzle'],
    featured: 0,
    description: 'Climb the great canopy on hand-placed platforms and gather every emerald on the way up.',
  },
];

export function seedIfEmpty() {
  if (get("SELECT value FROM meta WHERE key = 'seeded'")?.value) return { seeded: false, games: 0 };
  const gameCount = get('SELECT COUNT(*) AS n FROM games').n;
  if (gameCount > 0) {
    run("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')");
    return { seeded: false, games: 0 };
  }

  const ts = now();
  const ownerId = id();
  const ownerName = 'kiyostudio';
  let created = 0;

  tx(() => {
    const taken = get('SELECT id FROM users WHERE username = ?', [ownerName]);
    const uid = taken ? taken.id : ownerId;
    if (!taken) {
      run(
        'INSERT INTO users (id, username, email, password_hash, role, display_name, bio, avatar, accent, status, status_reason, created_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [
          uid,
          ownerName,
          'studio@kiyoverse.official',
          hashPassword(crypto.randomBytes(24).toString('hex')),
          'creator',
          'KIYO Studio',
          'The official KIYOVERSE showcase studio. Games here are built with Kiyo Forge and run on the native KIYOVERSE runtimes.',
          '🎮',
          '#5ef2ff',
          'active',
          '',
          ts,
          ts,
        ],
      );
      run('INSERT INTO wallets (user_id, balance, lifetime_earned, lifetime_spent, created_at) VALUES (?,?,?,?,?)', [uid, 0, 0, 0, ts]);
    }

    for (const entry of SHOWCASE) {
      const pkg = generateGamePackage(entry.prompt, { engine: entry.engine, theme: entry.theme, mode: entry.engine === 'kiyo-2d' && entry.category === 'Arena' ? 'arena' : undefined });
      pkg.meta.title = entry.title;
      pkg.meta.description = entry.description;
      pkg.meta.category = entry.category;
      pkg.meta.tags = entry.tags;
      pkg.meta.author = 'KIYO Studio';
      if (entry.engine === 'kiyo-2d' && entry.category === 'Arena') pkg.mode = 'arena';
      const slug = uniqueSlug(slugify(entry.title, 'game'));
      const gameId = id();
      const versionId = id();
      run(
        'INSERT INTO games (id, slug, owner_id, title, description, category, tags, cover, engine, multiplayer, status, featured, plays, current_version_id, created_at, updated_at, published_at, removed_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [
          gameId,
          slug,
          uid,
          entry.title,
          entry.description,
          entry.category,
          JSON.stringify(entry.tags),
          JSON.stringify(defaultCover(entry.title)),
          entry.engine,
          pkg.settings.multiplayer ? 1 : 0,
          'published',
          entry.featured || 0,
          0,
          versionId,
          ts,
          ts,
          ts,
          '',
        ],
      );
      run('INSERT INTO game_versions (id, game_id, version, label, notes, package, created_at, created_by, restored_from) VALUES (?,?,?,?,?,?,?,?,?)', [
        versionId,
        gameId,
        1,
        'Official release',
        'Built with Kiyo Forge for the KIYOVERSE launch showcase.',
        JSON.stringify(pkg),
        ts,
        uid,
        null,
      ]);
      if (entry.pass) {
        run('INSERT INTO game_passes (id, game_id, creator_id, name, description, perk, price, active, created_at) VALUES (?,?,?,?,?,?,?,?,?)', [
          id(),
          gameId,
          uid,
          entry.pass.name,
          entry.pass.description,
          entry.pass.perk,
          entry.pass.price,
          1,
          ts,
        ]);
      }
      created += 1;
    }
    run("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')");
  });

  return { seeded: true, games: created };
}
