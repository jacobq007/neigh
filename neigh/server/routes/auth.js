import { Router } from 'express';
import { db, notify } from '../db.js';
import { checkPassword, hashPassword, issueToken, makeInviteCode, requireAuth } from '../auth.js';
import { CITY, PLACES, RINGS, jitter, nearestPlace } from '../places.js';
import { INVITE_LIMIT, invitesLeft, privateUser, publicUser } from '../queries.js';
import { cleanPhone, cleanText, fail, locationFrom } from '../util.js';

export const APP_NAME = process.env.APP_NAME || 'neigh';

// One-tap demo login as the sample user @aarav. On for `npm run dev`; anywhere
// else only when explicitly asked for, since it skips the password.
export const DEMO_ENABLED =
  process.env.DEMO_LOGIN === 'true' || (process.argv.includes('--dev') && process.env.DEMO_LOGIN !== 'false');

const r = Router();

r.get('/meta', (_req, res) => {
  res.json({ appName: APP_NAME, city: CITY, places: PLACES, rings: RINGS, inviteLimit: INVITE_LIMIT, demo: DEMO_ENABLED });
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
