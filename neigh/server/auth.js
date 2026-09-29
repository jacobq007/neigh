import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR } from './db.js';

// Signing secret: from the environment in production, otherwise generated once
// and kept next to the database so logins survive restarts.
function loadSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const file = path.join(DATA_DIR, '.secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, s);
  return s;
}
const SECRET = loadSecret();
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 60; // 60 days

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function checkPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(password, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

export function issueToken(userId) {
  const body = b64(JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS }));
  return `${body}.${sign(body)}`;
}

function readToken(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expected = sign(body);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

const findUser = db.prepare('SELECT * FROM users WHERE id = ?');

export function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const payload = readToken(header.replace(/^Bearer\s+/i, ''));
  const user = payload && findUser.get(payload.uid);
  if (!user) return res.status(401).json({ error: 'Please log in again.' });
  req.user = user;
  next();
}

// People who joined with a phone to list a home ("listers") can use the
// Market; everything else needs a key from a neighbour.
export function requireMember(req, res, next) {
  if (req.user.access === 'lister') {
    return res.status(403).json({ error: 'Ask a neighbour for a key to use this part of neigh.', code: 'key_needed' });
  }
  next();
}

// A short code that changes every day (IST), e.g. a shop's counter code for
// stamping visits. Derived from the server secret, so it can't be guessed.
export function dailyCode(scope, digits = 4) {
  const day = new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 10);
  const n = parseInt(crypto.createHmac('sha256', SECRET).update(`${scope}:${day}`).digest('hex').slice(0, 8), 16);
  return String(n % 10 ** digits).padStart(digits, '0');
}

export const hashCode = (phone, code) => crypto.createHmac('sha256', SECRET).update(`${phone}:${code}`).digest('hex');

// Personal invite codes look like RIYA7K: a bit of the username plus randomness.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeInviteCode(username) {
  const stem = username.replace(/[^a-z]/gi, '').slice(0, 4).toUpperCase() || 'NEIGH';
  const exists = db.prepare('SELECT 1 FROM users WHERE invite_code = ?');
  for (;;) {
    let tail = '';
    for (let i = 0; i < 3; i++) tail += ALPHABET[crypto.randomInt(ALPHABET.length)];
    const code = stem + tail;
    if (!exists.get(code)) return code;
  }
}
