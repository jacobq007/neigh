// Where a neigh may be posted from, under the new rules: your home, your
// work or study place, or the neighbourhood you are verifiably in right now.
// Looking around another neighbourhood by hand is read-only, and outside the
// city there are no new neighs at all. (Meetups and Market listings keep a
// free location: the venue or the flat really is somewhere else.)
import { db } from './db.js';
import { dayTimeLabel, iso, now } from './clock.js';
import { placeById } from './places.js';
import { refuse } from './passon.js';
import { isNewcomer, presenceOf, workOf } from './presence.js';
import { rules } from './rules.js';

export function postingOrigin(user, from = 'home') {
  const r = rules();
  const steps = [];
  const first = user.name.split(' ')[0];
  const here = presenceOf(user);
  const home = placeById(user.place_id);

  if (here.kind === 'away') {
    refuse(steps, 403, 'Outside the city', `${first}'s last reading is outside the ${r.city_km} km city zone. They can read and reply, and post again once they are back.`, 'You’re outside the city right now. You can read and reply, and post again once you’re back.');
  }

  // "Here" while actually at one of their own places is just that place.
  let origin = ['home', 'work', 'here'].includes(from) ? from : 'home';
  if (origin === 'here' && here.kind !== 'visiting') origin = here.kind === 'work' ? 'work' : 'home';

  if (origin === 'home') {
    if (user.post_hold_until && user.post_hold_until > iso()) {
      refuse(
        steps,
        403,
        'Too soon after moving',
        `${first} moved home recently. Posting from ${home.name} opens on ${dayTimeLabel(Date.parse(user.post_hold_until))}, or at once if their phone is seen there.`,
        `You moved recently. You can post from ${home.name} from ${dayTimeLabel(Date.parse(user.post_hold_until))}, or as soon as the app sees you there.`
      );
    }
    steps.push({ state: 'ok', title: `Posting from home, ${home.name}`, text: 'Always allowed. The neigh is placed near their home, not on it.' });
    return { lat: user.lat, lng: user.lng, place: home, extra: {}, steps, origin };
  }

  if (origin === 'work') {
    const w = workOf(user);
    if (!w) refuse(steps, 400, 'No work or study place', `${first} has not set one.`, 'Add where you work or study in settings first.');
    steps.push({ state: 'ok', title: `Posting from their work or study place, ${w.place}`, text: 'One of their own places, so always allowed.' });
    return { lat: w.lat, lng: w.lng, place: placeById(w.place_id), extra: {}, steps, origin };
  }

  // Visiting: they have to be there, and recently.
  if (!here.fresh) {
    refuse(steps, 403, 'Not sure they are there', `Posting from ${here.place} needs a location reading from the last 10 minutes. The last one is ${here.age_min} minutes old.`, `To post from ${here.place}, the app needs to see you there. Open it there and try again.`);
  }
  steps.push({ state: 'ok', title: `Seen in ${here.place}`, text: `A reading ${here.age_min} min ago puts them there, inside the city.` });
  if (isNewcomer(user)) {
    refuse(steps, 403, 'Too new to post while visiting', `${first} joined less than ${r.newcomer_days} days ago. Newcomers post from home first.`, `You can post while visiting once you’ve been on neigh ${r.newcomer_days} days. For now, post from home.`);
  }
  const used = db
    .prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND created_at >= ? AND json_extract(extra, '$.visiting_from_id') IS NOT NULL")
    .get(user.id, iso(now() - 864e5)).n;
  if (used >= r.visiting_posts_per_day) {
    refuse(steps, 429, 'Visiting limit reached', `${first} has posted ${used} neighs while visiting in the last 24 hours; the limit is ${r.visiting_posts_per_day}.`, `That’s ${r.visiting_posts_per_day} neighs while visiting today, which is the limit. You can still post from home.`);
  }
  steps.push({ state: 'ok', title: 'Within the visiting limit', text: `${used} of ${r.visiting_posts_per_day} visiting neighs used in the last 24 hours. It will be marked "visiting from ${home.name}".` });
  return {
    lat: here.lat,
    lng: here.lng,
    place: placeById(here.place_id),
    extra: { visiting_from: home.name, visiting_from_id: home.id },
    steps,
    origin,
  };
}

// Where could this person post from right now? For the composer's choices
// and the simulator.
export function postingOptions(user) {
  const out = [];
  for (const from of ['home', 'work', 'here']) {
    if (from === 'work' && !workOf(user)) continue;
    const here = presenceOf(user);
    if (from === 'here' && here.kind !== 'visiting') continue;
    try {
      const o = postingOrigin(user, from);
      out.push({ from, ok: true, place: o.place.name });
    } catch (err) {
      out.push({ from, ok: false, place: from === 'here' ? here.place : from === 'work' ? workOf(user).place : placeById(user.place_id).name, why: err.message });
    }
  }
  return out;
}
