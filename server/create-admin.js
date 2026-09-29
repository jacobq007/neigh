// Create the first account on an empty (or any) database. Admins have
// unlimited invites, so this is how a real launch starts: create yourself,
// then send your invite link to your first neighbours.
//
//   npm run create-admin -- --username you --name "Your Name" [--place navrangpura] [--password ...]
//
// Leave out --password to have a strong one generated and printed once.
import crypto from 'node:crypto';
import { db } from './db.js';
import { hashPassword, makeInviteCode } from './auth.js';
import { PLACES, jitter, placeById } from './places.js';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

const username = String(arg('username') || '').toLowerCase();
const name = arg('name');
const place = placeById(arg('place') || 'navrangpura');
let password = arg('password');

if (!/^[a-z0-9_.]{3,20}$/.test(username) || !name) {
  console.error('Usage: npm run create-admin -- --username you --name "Your Name" [--place navrangpura] [--password ...]');
  process.exit(1);
}
if (!place) {
  console.error(`Unknown --place. Choose one of: ${PLACES.map((p) => p.id).join(', ')}`);
  process.exit(1);
}
if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
  console.error(`@${username} already exists.`);
  process.exit(1);
}
const generated = !password;
if (generated) password = crypto.randomBytes(9).toString('base64url');
if (password.length < 6) {
  console.error('Password must be at least 6 characters.');
  process.exit(1);
}

const home = jitter(place.lat, place.lng, 250);
const code = makeInviteCode(username);
db.prepare(
  `INSERT INTO users (username, name, password_hash, place_id, lat, lng, invite_code, is_admin)
   VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
).run(username, name, hashPassword(password), place.id, home.lat, home.lng, code);

console.log(`\nCreated admin @${username} in ${place.name}.`);
if (generated) console.log(`Password (shown once, change it later): ${password}`);
console.log(`Your invite code: ${code}   →   https://<your-domain>/join/${code}\n`);
