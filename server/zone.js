// Where is this person, as far as the feed is concerned?
//
// A pure function: given what we knew about someone, one new location
// reading and the rules, it returns what to remember next and a plain-words
// account of each step it took. Nothing here touches the database, so the
// app and the simulator run exactly the same logic, and the simulator can
// show the reasoning.
//
// The zones:
//   home      within the home zone of their home point, or still nearest to
//             their home neighbourhood's centre
//   work      the same, around their work or study place
//   visiting  settled in another neighbourhood
//   away      outside the city
//
// Three things keep the feed from flipping about (the same ideas geofencing
// uses): a margin (the new centre must be clearly closer), a dwell (it must
// stay the nearest across two readings), and a speed gate (someone passing
// through in a vehicle isn't visiting).
import { CITY, distanceKm, nearestPlace, placeById } from './places.js';
import { timeLabel } from './clock.js';

export const dist = (km) => (km < 1 ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m` : `${km.toFixed(1)} km`);
const mins = (n) => `${Math.round(n)} min`;

export function decideZone(user, reading, rules) {
  const steps = [];
  const say = (state, title, text) => steps.push({ state, title, text });
  const at = reading.at;
  const acc = Math.round(reading.accuracy ?? 50);
  const homePlace = placeById(user.place_id);
  const workPlace = user.work_lat != null ? placeById(user.work_place_id) : null;
  const was = { kind: user.zone_kind || 'home', place: placeById(user.zone_place_id) || homePlace };

  say('info', 'A location reading arrives', `${reading.lat.toFixed(4)}, ${reading.lng.toFixed(4)}, accurate to about ${acc} m, at ${timeLabel(at)}.`);

  if (acc > rules.max_accuracy_m) {
    say('no', 'Too vague to use', `Readings vaguer than ${rules.max_accuracy_m} m are thrown away. Nothing changes.`);
    return { patch: {}, steps, zone: was, switched: false };
  }

  const patch = { here_lat: reading.lat, here_lng: reading.lng, here_acc: acc, here_at: new Date(at).toISOString() };
  const settle = (kind, place) => {
    const changed = kind !== was.kind || place?.id !== was.place?.id;
    Object.assign(patch, { zone_kind: kind, zone_place_id: place?.id ?? null, cand_place_id: null, cand_since: null });
    if (changed || !user.zone_since) patch.zone_since = patch.here_at;
    return { patch, steps, zone: { kind, place }, switched: changed };
  };
  const stay = () => {
    Object.assign(patch, { cand_place_id: null, cand_since: null });
    return { patch, steps, zone: was, switched: false };
  };

  // How fast they're moving, from the previous reading.
  let fast = false;
  if (user.here_at) {
    const dt = (at - new Date(user.here_at).getTime()) / 60e3;
    if (dt > 0.2 && dt <= 30) {
      const moved = distanceKm(user.here_lat, user.here_lng, reading.lat, reading.lng);
      const speed = moved / (dt / 60);
      fast = speed > rules.max_speed_kmh;
      if (moved < 0.03) say('ok', 'How fast are they moving?', `They are in the same spot as ${mins(dt)} ago: standing still.`);
      else {
        say(
          fast ? 'wait' : 'ok',
          'How fast are they moving?',
          `${dist(moved)} since the last reading ${mins(dt)} ago, so about ${Math.round(speed)} km/h. ${
            fast ? `Faster than ${rules.max_speed_kmh} km/h: this looks like a ride through, not a visit.` : `Under ${rules.max_speed_kmh} km/h, slow enough to count as being here.`
          }`
        );
      }
    }
  }

  const fromCity = distanceKm(reading.lat, reading.lng, CITY.lat, CITY.lng);
  if (fromCity > rules.city_km) {
    say('no', 'Outside the city', `${dist(fromCity)} from the centre of ${CITY.name}, beyond the ${rules.city_km} km city zone. The feed stays on home; they can read and reply, not post.`);
    return settle('away', null);
  }

  const fromHome = distanceKm(reading.lat, reading.lng, user.lat, user.lng);
  if (fromHome <= rules.home_zone_km) {
    say('ok', 'Inside the home zone', `${dist(fromHome)} from their home point, within the ${rules.home_zone_km} km home zone. They are home: no waiting needed.`);
    return { ...settle('home', homePlace), atHome: true };
  }
  say('info', 'Outside the home zone', `${dist(fromHome)} from their home point; the home zone is ${rules.home_zone_km} km.`);

  if (workPlace) {
    const fromWork = distanceKm(reading.lat, reading.lng, user.work_lat, user.work_lng);
    if (fromWork <= rules.home_zone_km) {
      say('ok', 'At their work or study place', `${dist(fromWork)} from it, within ${rules.home_zone_km} km. The feed shows what's around ${workPlace.name}, as one of their own places.`);
      return settle('work', workPlace);
    }
  }

  // Which neighbourhood centre is nearest, and is it clearly nearer than the
  // one the feed is on now?
  const nearest = nearestPlace(reading.lat, reading.lng);
  const toNearest = distanceKm(reading.lat, reading.lng, nearest.lat, nearest.lng);
  const ref = was.kind === 'away' ? homePlace : was.place;
  const toRef = distanceKm(reading.lat, reading.lng, ref.lat, ref.lng);

  if (nearest.id === ref.id) {
    say('ok', `Still nearest to ${ref.name}`, `${ref.name}'s centre is ${dist(toRef)} away and no other centre is closer. Nothing to switch.`);
    if (was.kind === 'away') return settle(ref.id === homePlace.id ? 'home' : 'visiting', ref);
    return stay();
  }

  const gain = (toRef - toNearest) * 1000;
  say('info', 'Nearest neighbourhood', `${nearest.name}'s centre is ${dist(toNearest)} away; ${ref.name}'s, where the feed is now, is ${dist(toRef)} away.`);
  if (gain < rules.switch_margin_m) {
    say('no', 'Not clearly closer', `${nearest.name} is closer by only ${Math.max(0, Math.round(gain))} m. It has to be ${rules.switch_margin_m} m closer before the feed moves, so edges don't flicker. Staying on ${ref.name}.`);
    return stay();
  }
  say('ok', 'Clearly closer', `${nearest.name} is closer by ${dist(gain / 1000)}, more than the ${rules.switch_margin_m} m margin. It becomes the candidate.`);

  if (fast) {
    say('wait', 'Moving too fast to switch', `The feed stays on ${ref.name} until they slow down.`);
    return stay();
  }

  const kindFor = (place) => (place.id === homePlace.id ? 'home' : workPlace && place.id === workPlace.id ? 'work' : 'visiting');
  if (rules.dwell_min <= 0) {
    say('ok', `Switched to ${nearest.name}`, 'No waiting time is set, so the feed moves at once.');
    return settle(kindFor(nearest), nearest);
  }
  // A sighting only counts towards the wait for half an hour; after a long
  // gap (the app was closed) it starts again.
  const waited = user.cand_place_id === nearest.id && user.cand_since ? (at - new Date(user.cand_since).getTime()) / 60e3 : null;
  if (waited != null && waited <= 30) {
    if (waited >= rules.dwell_min) {
      say('ok', `Switched to ${nearest.name}`, `Still nearest after ${mins(waited)} (needs ${rules.dwell_min}). The feed now shows what's around them in ${nearest.name}.`);
      return settle(kindFor(nearest), nearest);
    }
    say('wait', 'Waiting to be sure', `${nearest.name} has been nearest for ${mins(waited)}; it needs ${rules.dwell_min} min. The feed stays on ${ref.name} for now.`);
    return { patch, steps, zone: was, switched: false };
  }
  Object.assign(patch, { cand_place_id: nearest.id, cand_since: patch.here_at });
  say('wait', 'First sighting', `This is the first reading in ${nearest.name}. If the next one, at least ${rules.dwell_min} min later, agrees, the feed will switch. Staying on ${ref.name} for now.`);
  return { patch, steps, zone: was, switched: false };
}
