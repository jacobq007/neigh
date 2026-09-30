// Applying location readings to people, and answering "where should this
// person's feed be centred?". The decision itself lives in zone.js.
import { db } from './db.js';
import { iso, now, dayTimeLabel } from './clock.js';
import { placeById } from './places.js';
import { isNew, rules } from './rules.js';
import { decideZone } from './zone.js';

const findUser = db.prepare('SELECT * FROM users WHERE id = ?');

// Take one reading for a person: decide their zone, remember it, and return
// the reasoning. `at` defaults to the rules clock.
export function applyReading(user, reading) {
  const r = rules();
  const out = decideZone(user, { lat: reading.lat, lng: reading.lng, accuracy: reading.accuracy, at: reading.at ?? now() }, r);
  const patch = { ...out.patch };
  // Being seen at a new home lifts the wait to post from it.
  if (out.atHome && user.post_hold_until && user.post_hold_until > iso()) {
    patch.post_hold_until = null;
    out.steps.push({ state: 'ok', title: 'Seen at the new home', text: 'They moved recently and had to wait to post from the new home. Their phone is there now, so the wait is lifted.' });
  }
  const keys = Object.keys(patch);
  if (keys.length) {
    db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => patch[k]), user.id);
  }
  return { ...out, user: findUser.get(user.id) };
}

// What the app knows about where someone is right now. A reading only lasts
// so long: with nothing newer, they're treated as at home again.
export function presenceOf(u) {
  const r = rules();
  const age = u.here_at ? (now() - Date.parse(u.here_at)) / 60e3 : null;
  const live = age != null && age <= r.presence_ttl_min;
  const kind = live ? u.zone_kind || 'home' : 'home';
  const place = kind === 'away' ? null : kind === 'home' ? placeById(u.place_id) : placeById(u.zone_place_id) || placeById(u.place_id);
  return {
    kind,
    place_id: place?.id ?? null,
    place: place?.name ?? null,
    lat: live ? u.here_lat : null,
    lng: live ? u.here_lng : null,
    since: live ? u.zone_since : null,
    at: u.here_at || null,
    age_min: age == null ? null : Math.round(age),
    live,
    // Fresh enough to post "from here": a reading in the last ten minutes.
    fresh: age != null && age <= 10,
    candidate:
      live && u.cand_place_id
        ? { place_id: u.cand_place_id, place: placeById(u.cand_place_id)?.name, since: u.cand_since, waited_min: Math.round((now() - Date.parse(u.cand_since)) / 60e3) }
        : null,
  };
}

export const workOf = (u) =>
  u.work_lat != null ? { place_id: u.work_place_id, place: placeById(u.work_place_id)?.name, lat: u.work_lat, lng: u.work_lng } : null;

// The point the feed, map and distances are measured from. Today's rules:
// always home. New rules: home, the work place, or where they're visiting;
// `pin` ("home" or "work") is the person choosing one of their own places.
export function feedPoint(u, pin) {
  const home = { lat: u.lat, lng: u.lng, kind: 'home', place_id: u.place_id, name: placeById(u.place_id)?.name };
  if (!isNew()) return home;
  const w = workOf(u);
  const work = w && { lat: w.lat, lng: w.lng, kind: 'work', place_id: w.place_id, name: w.place };
  if (pin === 'home') return home;
  if (pin === 'work' && work) return work;
  const p = presenceOf(u);
  if (p.kind === 'visiting') return { lat: p.lat, lng: p.lng, kind: 'visiting', place_id: p.place_id, name: p.place };
  if (p.kind === 'work' && work) return work;
  return home;
}

// Home moves: a free correction in the first week, then one move per
// `home_move_days`. Returns whether a move is allowed now, and why.
export function homeMoveRule(u) {
  const r = rules();
  const day = 864e5;
  const ageDays = (now() - Date.parse(u.created_at)) / day;
  if (u.home_moves === 0 && ageDays <= r.newcomer_days) {
    return { allowed: true, free: true, text: `This is a free correction: the account is ${Math.floor(ageDays)} days old and home has never changed.` };
  }
  if (u.home_set_at) {
    const next = Date.parse(u.home_set_at) + r.home_move_days * day;
    if (now() < next) {
      return { allowed: false, next_at: iso(next), text: `Home last changed on ${dayTimeLabel(Date.parse(u.home_set_at))}. It can change again after ${r.home_move_days} days, on ${dayTimeLabel(next)}.` };
    }
  }
  return { allowed: true, free: false, text: `Allowed. The next move will then have to wait ${r.home_move_days} days.` };
}

export const isSettling = (u) => !!u.settle_until && u.settle_until > iso();
export const isNewcomer = (u) => (now() - Date.parse(u.created_at)) / 864e5 < rules().newcomer_days;
