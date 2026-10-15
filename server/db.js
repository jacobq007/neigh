import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { distanceKm } from './places.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const DB_FILE = path.join(DATA_DIR, 'neigh.db');

export const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
db.function('dist_km', { deterministic: true }, (a, b, c, d) => distanceKm(a, b, c, d));

// Every neigh, whatever its kind: post, news, event, rental, item (second-hand)
// or business (an offer or a drop from a shop). Kind-specific fields live in
// "extra" (JSON); the ones we sort or filter on get real columns.
// For repeating meetups, starts_at is always the next occurrence.
// Market listings (rental, item) also carry a status and the last time the
// owner confirmed they're still available; they drop off after 21 days unless
// re-confirmed, so nothing stale lingers.
const POSTS_TABLE = (name) => `
CREATE TABLE IF NOT EXISTS ${name} (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  title TEXT,
  image TEXT,
  price INTEGER,
  starts_at TEXT,
  extra TEXT NOT NULL DEFAULT '{}',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  place_id TEXT NOT NULL,
  group_id INTEGER REFERENCES community_groups(id) ON DELETE SET NULL,
  shop_id INTEGER REFERENCES shops(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active',
  confirmed_at TEXT,
  held_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  held_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);`;

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar TEXT,
  phone TEXT,
  place_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  is_business INTEGER NOT NULL DEFAULT 0,
  business_name TEXT,
  business_category TEXT,
  -- "Now": one short line about what they're up to, and when it was set.
  now_text TEXT,
  now_at TEXT,
  invite_code TEXT NOT NULL UNIQUE,
  invited_by INTEGER REFERENCES users(id),
  is_admin INTEGER NOT NULL DEFAULT 0,
  -- Seeded demo accounts. Their contact buttons never dial or message anyone.
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS community_groups (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'circle',
  category TEXT NOT NULL DEFAULT 'Hangouts',
  place_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  creator_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id INTEGER NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (group_id, user_id)
);

${POSTS_TABLE('posts')}

-- Nods.
CREATE TABLE IF NOT EXISTS likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (post_id, user_id)
);

-- Chimes.
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS comments_post ON comments (post_id);

-- Passing a neigh on re-anchors it at the passer's home, so it shows up in
-- their neighbourhood's feed. That's how word travels.
CREATE TABLE IF NOT EXISTS passes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS passes_geo ON passes (lat, lng);

-- RSVPs for a meetup's next occurrence (cleared when a repeating one rolls on).
CREATE TABLE IF NOT EXISTS rsvps (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'going',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (post_id, user_id)
);

-- "I'm here": who actually showed up, per occurrence. Counts toward standing.
CREATE TABLE IF NOT EXISTS checkins (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  occurrence TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (post_id, user_id, occurrence)
);
CREATE INDEX IF NOT EXISTS checkins_user ON checkins (user_id);

-- Distinct neighbours who've seen a neigh ("Seen by").
CREATE TABLE IF NOT EXISTS post_views (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  group_id INTEGER REFERENCES community_groups(id) ON DELETE CASCADE,
  body TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, created_at);

-- ── Market ──────────────────────────────────────────────────────────
-- Photos for a listing, in order, each optionally tagged with the room.
CREATE TABLE IF NOT EXISTS post_photos (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  label TEXT,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS post_photos_post ON post_photos (post_id, position);

-- "I know the owner": neighbours vouching for whoever listed it.
CREATE TABLE IF NOT EXISTS vouches (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (post_id, user_id)
);

-- Visit requests for a home, against the owner's visiting slots.
CREATE TABLE IF NOT EXISTS visit_requests (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  share_phone INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (post_id, user_id)
);

-- "Tell me when a match lists nearby."
CREATE TABLE IF NOT EXISTS saved_searches (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  filters TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, kind, filters)
);

-- One-time codes for signing in with a phone number (owners without a key).
CREATE TABLE IF NOT EXISTS otp_codes (
  phone TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL
);

-- ── Shops ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS shops (
  id INTEGER PRIMARY KEY,
  owner_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  tagline TEXT,
  since_year INTEGER,
  sells TEXT NOT NULL DEFAULT '[]',
  price_range TEXT,
  address TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  place_id TEXT NOT NULL,
  hours TEXT NOT NULL DEFAULT '{}',
  contact TEXT NOT NULL DEFAULT '{}',
  payments TEXT NOT NULL DEFAULT '[]',
  delivery_km REAL,
  languages TEXT NOT NULL DEFAULT '[]',
  cover TEXT,
  photos TEXT NOT NULL DEFAULT '[]',
  stamp_goal INTEGER,
  stamp_reward TEXT,
  plan TEXT NOT NULL DEFAULT 'free',
  plan_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS shop_items (
  id INTEGER PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price INTEGER,
  position INTEGER NOT NULL DEFAULT 0
);

-- Recommendations take the place of star ratings.
CREATE TABLE IF NOT EXISTS shop_recs (
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (shop_id, user_id)
);

-- A claimed offer (with its counter code) or a held portion of a drop.
CREATE TABLE IF NOT EXISTS offer_claims (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  qty INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  redeemed_at TEXT,
  UNIQUE (post_id, user_id)
);

-- Stamp cards: one row per visit stamped, plus one per reward taken.
CREATE TABLE IF NOT EXISTS stamps (
  id INTEGER PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'stamp',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS stamps_shop ON stamps (shop_id, user_id);
`);

// Additive migrations for databases created by earlier versions.
function addColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumn('users', 'now_text', 'TEXT');
addColumn('users', 'now_at', 'TEXT');
// "member" joined with a key; "lister" signed up with a phone to list a home.
addColumn('users', 'access', "TEXT NOT NULL DEFAULT 'member'");
addColumn('community_groups', 'icon', "TEXT NOT NULL DEFAULT 'circle'");
addColumn('rsvps', 'status', "TEXT NOT NULL DEFAULT 'going'");

// v1.4: where you are, not just where you live.
// The latest location reading, and the zone the app has settled on from it:
// 'home', 'work', 'visiting' (another neighbourhood) or 'away' (out of the
// city). A candidate zone waits here until it has held for long enough.
addColumn('users', 'here_lat', 'REAL');
addColumn('users', 'here_lng', 'REAL');
addColumn('users', 'here_acc', 'REAL');
addColumn('users', 'here_at', 'TEXT');
addColumn('users', 'zone_kind', 'TEXT');
addColumn('users', 'zone_place_id', 'TEXT');
addColumn('users', 'zone_since', 'TEXT');
addColumn('users', 'cand_place_id', 'TEXT');
addColumn('users', 'cand_since', 'TEXT');
// An optional second place: where they work or study.
addColumn('users', 'work_place_id', 'TEXT');
addColumn('users', 'work_lat', 'REAL');
addColumn('users', 'work_lng', 'REAL');
addColumn('users', 'work_set_at', 'TEXT');
// Moving home is limited: when it last changed, how often, and the waits
// that follow a move (settling in; posting from the new home).
addColumn('users', 'home_set_at', 'TEXT');
addColumn('users', 'home_moves', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'settle_until', 'TEXT');
addColumn('users', 'post_hold_until', 'TEXT');
// Moderation: strikes from juries, and the pause or suspension that follows.
addColumn('users', 'strikes', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'paused_until', 'TEXT');
addColumn('users', 'suspended_at', 'TEXT');
addColumn('users', 'keys_frozen_until', 'TEXT');
// People made by the simulator (development only); wiped with one call.
addColumn('users', 'is_sim', 'INTEGER NOT NULL DEFAULT 0');
addColumn('posts', 'hidden', 'INTEGER NOT NULL DEFAULT 0');
// A pass is a vote for the passer's home neighbourhood. Newcomers' count half.
addColumn('passes', 'place_id', 'TEXT');
addColumn('passes', 'weight', 'REAL NOT NULL DEFAULT 1');
db.exec('UPDATE passes SET place_id = (SELECT place_id FROM users u WHERE u.id = passes.user_id) WHERE place_id IS NULL');

db.exec(`
-- A neigh "arrives" in a neighbourhood once enough of its residents have
-- passed it on. One row per neigh and neighbourhood, anchored at its centre.
CREATE TABLE IF NOT EXISTS arrivals (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (post_id, place_id)
);
CREATE INDEX IF NOT EXISTS arrivals_geo ON arrivals (lat, lng);

-- "Not for here": a resident saying a neigh doesn't belong in their
-- neighbourhood. Each one cancels a pass.
CREATE TABLE IF NOT EXISTS flags (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (post_id, user_id)
);

-- A reported neigh under review: by a jury of locals, or by an admin for
-- the serious reasons (scams, threats).
CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL UNIQUE REFERENCES posts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'jury',
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  note TEXT
);
CREATE TABLE IF NOT EXISTS case_jurors (
  case_id INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote TEXT,
  voted_at TEXT,
  PRIMARY KEY (case_id, user_id)
);

CREATE TABLE IF NOT EXISTS mutes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, muted_id)
);
CREATE INDEX IF NOT EXISTS users_place ON users (place_id);
CREATE INDEX IF NOT EXISTS passes_post_place ON passes (post_id, place_id);
`);

// v1.3: posts used to allow only a fixed list of types (no second-hand items)
// and had no listing columns. SQLite can't drop a CHECK in place, so rebuild
// the table once, keeping every row and id.
if (/CHECK \(type IN/.test(db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'posts'").get()?.sql || '')) {
  const keep = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name).join(', ');
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(POSTS_TABLE('posts_v13'));
    db.exec(`INSERT INTO posts_v13 (${keep}) SELECT ${keep} FROM posts`);
    db.exec('DROP TABLE posts');
    db.exec('ALTER TABLE posts_v13 RENAME TO posts');
    db.exec("UPDATE posts SET confirmed_at = created_at WHERE type IN ('rental', 'item') AND confirmed_at IS NULL");
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}
db.exec(`
CREATE INDEX IF NOT EXISTS posts_geo ON posts (lat, lng);
CREATE INDEX IF NOT EXISTS posts_created ON posts (created_at);
CREATE INDEX IF NOT EXISTS posts_group ON posts (group_id);
CREATE INDEX IF NOT EXISTS posts_user ON posts (user_id);
CREATE INDEX IF NOT EXISTS posts_type_status ON posts (type, status);
CREATE INDEX IF NOT EXISTS posts_shop ON posts (shop_id);
`);

// ── Meet: ticketed events ───────────────────────────────────────────
// An event that sells passes is an ordinary 'event' post marked ticketed in
// extra. It runs on one or more nights, and posts.starts_at follows the next
// one that hasn't finished.
db.exec(`
CREATE TABLE IF NOT EXISTS event_nights (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  -- People a night can hold, counting everyone each pass admits.
  capacity INTEGER
);
CREATE INDEX IF NOT EXISTS event_nights_post ON event_nights (post_id, starts_at);

-- What people can buy. A pass admits one or more people, for one night or,
-- as a season pass, for every night. qty is how many can be sold per night
-- (in all, for a season pass); null means only the night's capacity limits it.
CREATE TABLE IF NOT EXISTS pass_types (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  note TEXT,
  price INTEGER NOT NULL DEFAULT 0,
  admits INTEGER NOT NULL DEFAULT 1,
  qty INTEGER,
  season INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS pass_types_post ON pass_types (post_id, position);

-- One checkout. No payment provider is connected yet, so orders are confirmed
-- as paid in test mode, with a test reference, and no money moves.
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subtotal INTEGER NOT NULL,
  fee INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  payment_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS orders_post ON orders (post_id, created_at);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id);

-- A pass: what's shown, and scanned, at the gate. night_id is null for a
-- season pass. names is whoever the buyer put on it.
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  pass_type_id INTEGER NOT NULL REFERENCES pass_types(id) ON DELETE CASCADE,
  night_id INTEGER REFERENCES event_nights(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  names TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL UNIQUE,
  admits INTEGER NOT NULL DEFAULT 1,
  price INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'valid',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS tickets_post_night ON tickets (post_id, night_id);
CREATE INDEX IF NOT EXISTS tickets_user ON tickets (user_id);

-- In at the gate: a pass gets in once per night.
CREATE TABLE IF NOT EXISTS ticket_scans (
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  night_id INTEGER NOT NULL REFERENCES event_nights(id) ON DELETE CASCADE,
  scanned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (ticket_id, night_id)
);
CREATE INDEX IF NOT EXISTS ticket_scans_night ON ticket_scans (night_id);
`);
// Where an organiser's pass money goes (a UPI ID), once payments are live.
addColumn('users', 'payout_upi', 'TEXT');

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function notify({ userId, actorId = null, kind, postId = null, groupId = null, body = null }) {
  if (actorId && userId === actorId) return;
  db.prepare(
    'INSERT INTO notifications (user_id, actor_id, kind, post_id, group_id, body) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, actorId, kind, postId, groupId, body);
}
