import crypto from 'node:crypto';
import { Router } from 'express';
import { db, notify } from '../db.js';
import { checkPassword, hashCode, hashPassword, issueToken, makeInviteCode, requireAuth } from '../auth.js';
import { CITY, PLACES, RINGS, jitter, nearestPlace } from '../places.js';
import { INVITE_LIMIT, invitesLeft, privateUser, publicUser } from '../queries.js';
import { cleanPhone, cleanText, fail, locationFrom } from '../util.js';
import { DEV, rules } from '../rules.js';

export const APP_NAME = process.env.APP_NAME || 'neigh';

// One-tap demo login as the sample user @aarav. On for `npm run dev`; anywhere
// else only when explicitly asked for, since it skips the password.
export const DEMO_ENABLED =
  process.env.DEMO_LOGIN === 'true' || (process.argv.includes('--dev') && process.env.DEMO_LOGIN !== 'false');

const r = Router();

// In the demo, a real key with keys left on it, so the welcome page can offer
// "Try a sample key". Aarav's if he has any left.
function sampleKey() {
  if (!DEMO_ENABLED) return undefined;
  const users = db.prepare("SELECT * FROM users WHERE invite_code IS NOT NULL ORDER BY username = 'aarav' DESC, id").all();
  return users.find((u) => invitesLeft(u) > 0)?.invite_code;
}

r.get('/meta', (_req, res) => {
  const phoneLogin = !!process.env.SMS_WEBHOOK_URL || DEMO_ENABLED || process.argv.includes('--dev');
  const rl = rules();
  res.json({
    appName: APP_NAME,
    city: CITY,
    places: PLACES,
    rings: RINGS,
    inviteLimit: INVITE_LIMIT,
    demo: DEMO_ENABLED,
    sampleKey: sampleKey(),
    phoneLogin,
    // Which location and pass-on rules the app is running, and the numbers
    // the screens need to explain them.
    rules: {
      model: rl.model,
      home_zone_km: rl.home_zone_km,
      reading_every_min: rl.reading_every_min,
      passes_per_day: rl.passes_per_day,
      visiting_posts_per_day: rl.visiting_posts_per_day,
      home_move_days: rl.home_move_days,
    },
    sim: DEV,
  });
});

function inviterFor(code) {
  const inviter = db.prepare('SELECT * FROM users WHERE invite_code = ? COLLATE NOCASE').get(cleanText(code, 20));
  if (!inviter) fail(404, "That key doesn't open anything. Double-check it with the neighbour who gave it to you.");
  if (invitesLeft(inviter) <= 0) fail(410, `${inviter.name} has handed out all of their keys. Ask another neighbour.`);
  return inviter;
}

r.post('/auth/check-invite', (req, res) => {
  const inviter = inviterFor(req.body.code);
  res.json({ code: inviter.invite_code, inviter: publicUser(inviter) });
});

r.post('/auth/signup', (req, res) => {
  const inviter = inviterFor(req.body.code);
  const name = cleanText(req.body.name, 40);
  const username = cleanText(req.body.username, 20).toLowerCase().replace(/^@/, '');
  const password = String(req.body.password || '');
  if (!name) fail(400, 'What should neighbours call you?');
  if (!/^[a-z0-9_.]{3,20}$/.test(username)) fail(400, 'Usernames are 3–20 letters, numbers, dots or underscores.');
  if (password.length < 6) fail(400, 'Use at least 6 characters for your password.');
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) fail(409, `@${username} is taken.`);
  const phone = cleanPhone(req.body.phone);
  // One number, one person: it's how owners are told apart from brokers.
  if (phone && db.prepare('SELECT 1 FROM users WHERE phone = ?').get(phone)) fail(409, 'That number is already on neigh. Log in with it instead.');
  const loc = locationFrom(req.body);
  if (!loc) fail(400, 'Pick your neighbourhood so we can show you what is nearby.');
  // Home is stored near, not exactly at, the chosen point.
  const home = loc.exact ? jitter(loc.lat, loc.lng, 150) : jitter(loc.lat, loc.lng, 250);
  const place = nearestPlace(loc.lat, loc.lng);

  const info = db
    .prepare(
      `INSERT INTO users (username, name, password_hash, phone, place_id, lat, lng, invite_code, invited_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(username, name, hashPassword(password), phone, place.id, home.lat, home.lng, makeInviteCode(username), inviter.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  notify({ userId: inviter.id, actorId: user.id, kind: 'joined', body: `joined ${APP_NAME} with your key` });
  res.status(201).json({ token: issueToken(user.id), user: privateUser(user) });
});

r.post('/auth/login', (req, res) => {
  const username = cleanText(req.body.username, 40).toLowerCase().replace(/^@/, '');
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !checkPassword(String(req.body.password || ''), user.password_hash)) {
    fail(401, "That username and password don't match.");
  }
  res.json({ token: issueToken(user.id), user: privateUser(user) });
});

r.post('/auth/demo', (_req, res) => {
  if (!DEMO_ENABLED) fail(404, 'Not found');
  const user = db.prepare("SELECT * FROM users WHERE username = 'aarav'").get();
  if (!user) fail(404, 'Demo data is missing. Run `npm run seed`.');
  res.json({ token: issueToken(user.id), user: privateUser(user) });
});

r.get('/me', requireAuth, (req, res) => res.json(privateUser(req.user)));

// ── Signing in with a phone number ──────────────────────────────────
// Owners can list a home without a key: they verify their number and get a
// Market-only account ("lister"). Members can use the same code to log in.
// Codes go out through an SMS webhook (SMS_WEBHOOK_URL). In development they
// are printed in the server log and returned to the screen instead.
const SMS_WEBHOOK = process.env.SMS_WEBHOOK_URL || null;
const DEV_CODES = !SMS_WEBHOOK && (DEMO_ENABLED || process.argv.includes('--dev'));

async function startPhone(req, res) {
  const phone = cleanPhone(req.body.phone) || fail(400, 'Enter your 10-digit mobile number.');
  if (!SMS_WEBHOOK && !DEV_CODES) fail(503, 'Signing in with a phone isn’t set up on this server yet.');
  const last = db.prepare('SELECT sent_at FROM otp_codes WHERE phone = ?').get(phone);
  if (last && Date.now() - new Date(last.sent_at).getTime() < 30e3) fail(429, 'Give it a few seconds before asking for another code.');
  const code = String(crypto.randomInt(100000, 1000000));
  const now = new Date();
  db.prepare(
    `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?)
     ON CONFLICT (phone) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at`
  ).run(phone, hashCode(phone, code), new Date(now.getTime() + 10 * 60e3).toISOString(), now.toISOString());
  if (SMS_WEBHOOK) {
    const sent = await fetch(SMS_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: `+91${phone}`, message: `${code} is your ${APP_NAME} code. It expires in 10 minutes.` }),
    }).catch(() => null);
    if (!sent?.ok) fail(502, 'Couldn’t send the code. Try again in a minute.');
  } else {
    console.log(`[dev] ${APP_NAME} code for ${phone}: ${code}`);
  }
  const exists = !!db.prepare('SELECT 1 FROM users WHERE phone = ?').get(phone);
  res.json({ sent: true, exists, ...(DEV_CODES ? { dev_code: code } : {}) });
}
r.post('/auth/phone/start', (req, res, next) => startPhone(req, res).catch(next));

r.post('/auth/phone/verify', (req, res) => {
  const phone = cleanPhone(req.body.phone) || fail(400, 'Enter your mobile number.');
  const row = db.prepare('SELECT * FROM otp_codes WHERE phone = ?').get(phone);
  if (!row || row.expires_at < new Date().toISOString()) fail(400, 'That code has expired. Ask for a new one.');
  if (row.attempts >= 5) fail(429, 'Too many tries. Ask for a new code.');
  if (hashCode(phone, String(req.body.code || '').trim()) !== row.code_hash) {
    db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = ?').run(phone);
    fail(400, 'That code isn’t right.');
  }

  let user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  let created = false;
  if (!user) {
    const name = cleanText(req.body.name, 40) || fail(400, 'What should neighbours call you?');
    const loc = locationFrom(req.body) || fail(400, 'Where is the place you’re listing?');
    const home = jitter(loc.lat, loc.lng, 250);
    const place = nearestPlace(loc.lat, loc.lng);
    const stem = name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 14) || 'owner';
    let username = stem;
    while (username.length < 3 || db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
      username = `${stem}${crypto.randomInt(10, 1000)}`;
    }
    const info = db
      .prepare(
        `INSERT INTO users (username, name, password_hash, phone, place_id, lat, lng, invite_code, access)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'lister')`
      )
      .run(username, name, hashPassword(crypto.randomBytes(24).toString('hex')), phone, place.id, home.lat, home.lng, makeInviteCode(username));
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    created = true;
  }
  db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(phone);
  res.json({ token: issueToken(user.id), user: privateUser(user), created });
});

// An owner who gets a key becomes a full neighbour.
r.post('/auth/upgrade', requireAuth, (req, res) => {
  if (req.user.access !== 'lister') fail(400, 'You already have a key.');
  const inviter = inviterFor(req.body.code);
  db.prepare("UPDATE users SET access = 'member', invited_by = ? WHERE id = ?").run(inviter.id, req.user.id);
  notify({ userId: inviter.id, actorId: req.user.id, kind: 'joined', body: `joined ${APP_NAME} with your key` });
  res.json(privateUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)));
});

r.get('/invites', requireAuth, (req, res) => {
  const joined = db
    .prepare('SELECT * FROM users WHERE invited_by = ? ORDER BY created_at DESC')
    .all(req.user.id)
    .map(publicUser);
  const left = invitesLeft(req.user);
  res.json({
    code: req.user.invite_code,
    limit: req.user.is_admin ? null : INVITE_LIMIT,
    left: Number.isFinite(left) ? left : null,
    joined,
    invited_by: publicUser(req.user.invited_by && db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.invited_by)),
  });
});

export default r;
