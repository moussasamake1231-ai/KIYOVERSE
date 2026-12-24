/** KIYOVERSE server entry: Express API + static client + WebSocket multiplayer on 0.0.0.0:PORT. */
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initDb, flushNow, closeDb } from './db.js';
import { attachUser } from './auth.js';
import { seedIfEmpty } from './seed.js';
import { attachMultiplayer, roomsSummary, closeMultiplayer } from './multiplayer.js';
import { HttpError, route } from './lib/util.js';
import { supabaseStatus } from './supabase.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import socialRoutes from './routes/social.js';
import studioRoutes from './routes/studio.js';
import economyRoutes from './routes/economy.js';
import adminRoutes from './routes/admin.js';
import gamesRoutes from './routes/games.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const indexHtml = path.join(distDir, 'index.html');
const PORT = Number(process.env.PORT) || 8080;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  const frameAncestors = req.path.startsWith('/embed') ? '*' : "'self'";
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; font-src 'self' data:; frame-ancestors ${frameAncestors}; base-uri 'self'; form-action 'self'; object-src 'none'`,
  );
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});

app.use(express.json({ limit: '300kb' }));
app.use(attachUser);

app.get(
  '/api/health',
  route((_req, res) => {
    res.json({ ok: true, name: 'KIYOVERSE', time: Date.now(), storage: supabaseStatus() });
  }),
);

app.get('/api/games/:slug/rooms', roomsSummary);

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/social', socialRoutes);
app.use('/api/studio', studioRoutes);
app.use('/api/economy', economyRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', gamesRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.', code: 'not_found' });
});

if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (!fs.existsSync(indexHtml)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });
} else {
  app.use((_req, res) => {
    res.status(503).send('KIYOVERSE client has not been built yet. Run "npm run build", then restart.');
  });
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.', code: 'too_large' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON.', code: 'bad_json' });
  }
  console.error('[kiyoverse] unhandled error:', err);
  if (res.headersSent) return res.end();
  res.status(500).json({ error: 'Unexpected server error.', code: 'server_error' });
});

async function main() {
  await initDb();
  const seed = seedIfEmpty();
  if (seed.seeded) console.log(`[kiyoverse] seeded ${seed.games} showcase games`);
  const server = http.createServer(app);
  attachMultiplayer(server);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[kiyoverse] KIYOVERSE listening on 0.0.0.0:${PORT} (storage: ${supabaseStatus().mode})`);
  });

  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`[kiyoverse] ${signal} received, flushing data...`);
    closeMultiplayer();
    flushNow();
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    console.error('[kiyoverse] unhandled rejection:', reason);
  });
}

main().catch((err) => {
  console.error('[kiyoverse] fatal startup error:', err);
  process.exit(1);
});
