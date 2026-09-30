// Changing where you live, or where you work or study. Home is asked, never
// detected, and changing it costs time: a free correction in the first
// week, then one move per `home_move_days`, a settling-in period, and a wait
// before posting from the new home (lifted if the phone is seen there).
import { db } from './db.js';
import { dayTimeLabel, iso, now } from './clock.js';
import { distanceKm, nearestPlace, placeById } from './places.js';
import { refuse } from './passon.js';
import { homeMoveRule } from './presence.js';
import { rules } from './rules.js';

const findUser = db.prepare('SELECT * FROM users WHERE id = ?');

export function moveHome(user, point) {
  const r = rules();
  const steps = [];
  const first = user.name.split(' ')[0];
  const from = placeById(user.place_id);
  const to = nearestPlace(point.lat, point.lng);
  const rule = homeMoveRule(user);
  if (!rule.allowed) {
    refuse(steps, 403, 'Too soon to move again', rule.text, `You changed home recently. You can change it again on ${dayTimeLabel(Date.parse(rule.next_at))}.`);
  }
  steps.push({ state: 'ok', title: `${first} moves home from ${from.name} to ${to.name}`, text: rule.text });

  const stamp = iso();
  if (rule.free) {
    db.prepare('UPDATE users SET place_id = ?, lat = ?, lng = ?, home_set_at = ?, home_moves = home_moves + 1 WHERE id = ?').run(to.id, point.lat, point.lng, stamp, user.id);
    steps.push({ state: 'info', title: 'No waiting this time', text: 'A first-week correction has no settling-in period and no wait to post.' });
  } else {
    const settle = now() + r.settle_days * 864e5;
    const hold = now() + r.move_wait_hours * 3600e3;
    db.prepare(
      'UPDATE users SET place_id = ?, lat = ?, lng = ?, home_set_at = ?, home_moves = home_moves + 1, settle_until = ?, post_hold_until = ? WHERE id = ?'
    ).run(to.id, point.lat, point.lng, stamp, r.settle_days ? iso(settle) : null, r.move_wait_hours ? iso(hold) : null, user.id);
    if (r.settle_days) steps.push({ state: 'wait', title: 'Settling in', text: `Until ${dayTimeLabel(settle)} they show as "new in ${to.name}" and cannot pass on or vouch.` });
    if (r.move_wait_hours) steps.push({ state: 'wait', title: 'A wait to post from the new home', text: `Until ${dayTimeLabel(hold)}, unless their phone is seen within ${r.home_zone_km} km of the new home, which lifts it at once.` });
  }
  // Their zone starts again from the new home.
  db.prepare("UPDATE users SET zone_kind = NULL, zone_place_id = NULL, zone_since = NULL, cand_place_id = NULL, cand_since = NULL WHERE id = ?").run(user.id);
  return { steps, user: findUser.get(user.id) };
}

export function setWork(user, point) {
  const r = rules();
  const steps = [];
  const first = user.name.split(' ')[0];
  if (user.work_set_at && point) {
    const next = Date.parse(user.work_set_at) + r.work_move_days * 864e5;
    if (user.work_lat != null && now() < next) {
      refuse(
        steps,
        403,
        'Too soon to change it',
        `${first}'s work or study place last changed on ${dayTimeLabel(Date.parse(user.work_set_at))}. It can change again on ${dayTimeLabel(next)}.`,
        `You changed this recently. You can change it again on ${dayTimeLabel(next)}.`
      );
    }
  }
  if (!point) {
    db.prepare('UPDATE users SET work_place_id = NULL, work_lat = NULL, work_lng = NULL WHERE id = ?').run(user.id);
    steps.push({ state: 'info', title: 'Work or study place removed', text: `${first} has only a home now.` });
    return { steps, user: findUser.get(user.id) };
  }
  const place = nearestPlace(point.lat, point.lng);
  if (distanceKm(point.lat, point.lng, user.lat, user.lng) <= r.home_zone_km) {
    refuse(steps, 400, 'That is their home zone', `It is within ${r.home_zone_km} km of their home, so it would add nothing.`, 'That’s inside your home zone already. Pick somewhere further away.');
  }
  db.prepare('UPDATE users SET work_place_id = ?, work_lat = ?, work_lng = ?, work_set_at = ? WHERE id = ?').run(place.id, point.lat, point.lng, iso(), user.id);
  steps.push({ state: 'ok', title: `${first}'s work or study place is ${place.name}`, text: `They can see what is around it and post from it, like home. It can change again in ${r.work_move_days} days.` });
  return { steps, user: findUser.get(user.id) };
}
