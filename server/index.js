import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { db, UPLOAD_DIR } from './db.js';
import { seed, seedMeet } from './seed.js';
import authRoutes, { APP_NAME, DEMO_ENABLED } from './routes/auth.js';
import postRoutes from './routes/posts.js';
import groupRoutes from './routes/groups.js';
import userRoutes from './routes/users.js';
import marketRoutes from './routes/market.js';
import shopRoutes from './routes/shops.js';
import civicRoutes from './routes/civic.js';
import searchRoutes from './routes/search.js';
import simRoutes from './routes/sim.js';
import meetRoutes from './routes/meet.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(root, 'dist');
// --port wins (the dev script pins the API to 4000 so it never collides with
// Vite); otherwise hosting platforms tell us via PORT.
const portArg = process.argv.find((a) => a.startsWith('--port='));
const PORT = Number(portArg?.split('=')[1] || process.env.PORT || 4000);
const DEV = process.argv.includes('--dev');

// First run in development: fill the city with sample neighbours so there's
// something to see. Production starts empty — see `npm run create-admin`.
if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  if (DEV || process.env.SEED_SAMPLE_DATA === 'true') seed();
  else console.log('Empty database. Create the first account with: npm run create-admin -- --username you --name "Your Name"');
} else if (DEV && !db.prepare('SELECT 1 FROM event_nights LIMIT 1').get() && db.prepare("SELECT 1 FROM users WHERE username = 'aarav' AND is_sample = 1").get()) {
  // A sample database from before Meet sold passes: add the ticketed events.
  seedMeet();
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  // Uploaded files are only ever images; never let a browser guess otherwise.
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(express.json({ limit: '100kb' }));

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));
// Market and Shops first: they're the parts open to owners without a key.
// The simulator's API exists only in development.
if (DEV) app.use('/api', simRoutes);
app.use('/api', authRoutes, marketRoutes, shopRoutes, searchRoutes, civicRoutes, meetRoutes, postRoutes, groupRoutes, userRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Production: serve the built web app, and let the client router handle paths.
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'That photo is too big (8 MB max).' : err.message;
    return res.status(400).json({ error: msg });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side.' : err.message });
});

app.listen(PORT, () => {
  console.log(`${APP_NAME} API on http://localhost:${PORT}${DEMO_ENABLED ? '  (demo login enabled)' : ''}`);
});
