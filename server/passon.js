// Pass on, under the new rules: a pass is a vote, "my home neighbourhood
// should hear this". A neigh arrives in a neighbourhood only once enough of
// its residents have passed it on, so word needs several people at each hop.
// (The idea that things worth spreading need more than one voice per step is
// well studied; see Centola on complex contagion.)
//
// Every function returns the steps it took in plain words, for the
// simulator's explanation panel.
import { db, notify } from './db.js';
import { iso, now } from './clock.js';
import { distanceKm, placeById } from './places.js';
import { isNewcomer, isSettling, presenceOf } from './presence.js';
import { rules } from './rules.js';
import { dist } from './zone.js';

// Refuse with a reason. `text` explains it about the person (for the
// simulator); `you` says it to them (for the app).
export function refuse(steps, status, title, text, you = text) {
  steps.push({ state: 'no', title, text });
  const err = new Error(you);
  err.status = status;
  err.steps = steps;
  throw err;
}

// How many passes a neighbourhood needs: it grows slowly with how many
// people live there, between the fewest and the most the rules allow.
export function thresholdFor(placeId) {
  const r = rules();
  const residents = db.prepare('SELECT COUNT(*) AS n FROM users WHERE place_id = ? AND suspended_at IS NULL').get(placeId).n;
  const raw = Math.ceil(Math.sqrt(residents) / 2);
  return { residents, raw, needed: Math.min(r.pass_max, Math.max(r.pass_min, raw)) };
}

// Where a neigh stands in one neighbourhood.
export function placeStatus(postId, placeId) {
  const r = rules();
  const since = iso(now() - r.pass_window_hours * 3600e3);
  const p = db
    .prepare('SELECT COUNT(*) AS n, COALESCE(SUM(weight), 0) AS w FROM passes WHERE post_id = ? AND place_id = ? AND created_at >= ?')
    .get(postId, placeId, since);
  const all = db.prepare('SELECT COALESCE(SUM(weight), 0) AS w FROM passes WHERE post_id = ? AND place_id = ?').get(postId, placeId).w;
  const flags = db.prepare('SELECT COUNT(*) AS n FROM flags WHERE post_id = ? AND place_id = ?').get(postId, placeId).n;
  const arrival = db.prepare('SELECT at FROM arrivals WHERE post_id = ? AND place_id = ?').get(postId, placeId);
  const t = thresholdFor(placeId);
  return {
    place_id: placeId,
    place: placeById(placeId)?.name,
    passes: p.n,
    weight: p.w,
    flags,
    score: Math.round((p.w - flags) * 10) / 10,
    all_time: Math.round((all - flags) * 10) / 10,
    needed: t.needed,
    residents: t.residents,
    raw: t.raw,
    arrived: !!arrival,
    arrived_at: arrival?.at || null,
  };
}

export const arrivalsOf = (postId) =>
  db
    .prepare('SELECT place_id, at FROM arrivals WHERE post_id = ? ORDER BY at')
    .all(postId)
    .map((a) => ({ ...a, place: placeById(a.place_id)?.name }));

// After a pass or a flag changes the count: does the neigh arrive, or get
// withdrawn?
function settle(post, placeId, steps) {
  const r = rules();
  const s = placeStatus(post.id, placeId);
  const place = placeById(placeId);
  if (!s.arrived && s.score >= s.needed) {
    db.prepare('INSERT OR IGNORE INTO arrivals (post_id, place_id, lat, lng, at) VALUES (?, ?, ?, ?, ?)').run(post.id, placeId, place.lat, place.lng, iso());
    steps.push({ state: 'ok', title: `It arrives in ${place.name}`, text: `${s.score} of ${s.needed}: enough residents have passed it on. It now shows in ${place.name}'s feed, once, as "Passed on by…".` });
    notify({ userId: post.author.id, kind: 'arrive', postId: post.id, body: `Your neigh reached ${place.name}: ${s.passes} neighbours there passed it on.` });
    const reached = db.prepare('SELECT COUNT(*) AS n FROM arrivals WHERE post_id = ?').get(post.id).n;
    if (reached === r.town_places) {
      steps.push({ state: 'ok', title: 'Talk of the town', text: `That is ${reached} neighbourhoods. It now shows to everyone in the city.` });
      notify({ userId: post.author.id, kind: 'arrive', postId: post.id, body: `Your neigh is the talk of the town: it reached ${reached} neighbourhoods.` });
    }
    return { ...s, arrived: true, arrived_at: iso(), just_arrived: true };
  }
  if (s.arrived && s.all_time < 1) {
    db.prepare('DELETE FROM arrivals WHERE post_id = ? AND place_id = ?').run(post.id, placeId);
    steps.push({ state: 'no', title: `Withdrawn from ${place.name}`, text: '"Not for here" flags have cancelled every pass, so it leaves this neighbourhood\'s feed.' });
    return { ...s, arrived: false, arrived_at: null };
  }
  if (!s.arrived) {
    const more = Math.ceil(s.needed - s.score);
    steps.push({ state: 'wait', title: 'Not there yet', text: `${s.score} of ${s.needed}. ${more} more ${more === 1 ? 'resident' : 'residents'} of ${place.name} and it arrives.` });
  }
  return s;
}

// One person passing a neigh on (or taking their pass back).
export function passOn(user, post) {
  const r = rules();
  const steps = [];
  const first = user.name.split(' ')[0];
  const home = placeById(user.place_id);
  if (post.author.id === user.id) refuse(steps, 400, 'It is their own neigh', 'It already starts in their neighbourhood.', 'It’s your neigh — it already starts in your neighbourhood.');

  const had = db.prepare('SELECT 1 FROM passes WHERE post_id = ? AND user_id = ?').get(post.id, user.id);
  if (had) {
    db.prepare('DELETE FROM passes WHERE post_id = ? AND user_id = ?').run(post.id, user.id);
    steps.push({ state: 'info', title: `${first} takes the pass back`, text: `${home.name} has one pass fewer.` });
    return { passed: false, status: settle(post, home.id, steps), steps };
  }

  if (isSettling(user)) refuse(steps, 403, 'Still settling in', `${first} moved home recently. Passing on opens again once the ${r.settle_days}-day settling-in period ends.`, `You moved home recently. You can pass things on once you’ve been there ${r.settle_days} days.`);

  const here = presenceOf(user);
  steps.push({
    state: 'info',
    title: 'Whose neighbourhood does it count for?',
    text: `${first} lives in ${home.name}${here.kind === 'visiting' ? ` and is visiting ${here.place} right now` : ''}. A pass always counts for home, wherever it is made.`,
  });

  const s0 = placeStatus(post.id, home.id);
  const fromHome = distanceKm(post.lat, post.lng, user.lat, user.lng);
  if (fromHome <= r.home_zone_km && !s0.arrived) {
    refuse(steps, 400, 'Already around them', `It was posted ${dist(fromHome)} from ${first}'s home, inside the home zone. Their neighbours already see it; there is nothing to pass on.`, 'This is already around you, so your neighbours see it too. Pass on is for carrying word in from further away.');
  }

  const used = db.prepare('SELECT COUNT(*) AS n FROM passes WHERE user_id = ? AND created_at >= ?').get(user.id, iso(now() - 864e5)).n;
  if (used >= r.passes_per_day) refuse(steps, 429, 'Out of passes for today', `${first} has used all ${r.passes_per_day} passes in the last 24 hours.`, `You’ve used all ${r.passes_per_day} of today’s passes. More tomorrow.`);
  steps.push({ state: 'ok', title: 'Within the daily budget', text: `${used} of ${r.passes_per_day} passes used in the last 24 hours.` });

  db.prepare('DELETE FROM flags WHERE post_id = ? AND user_id = ?').run(post.id, user.id);
  const weight = isNewcomer(user) ? 0.5 : 1;
  db.prepare('INSERT INTO passes (post_id, user_id, lat, lng, place_id, weight, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    post.id, user.id, user.lat, user.lng, home.id, weight, iso()
  );
  if (weight < 1) steps.push({ state: 'info', title: 'A newcomer\'s pass', text: `${first} joined less than ${r.newcomer_days} days ago, so this pass counts half.` });

  const t = thresholdFor(home.id);
  steps.push({
    state: 'info',
    title: `How many does ${home.name} need?`,
    text: `${home.name} has ${t.residents} residents. Half the square root of that, rounded up, is ${t.raw}; kept between ${r.pass_min} and ${r.pass_max}, it needs ${t.needed}. Only passes from the last ${r.pass_window_hours} hours count.`,
  });
  const status = settle(post, home.id, steps);
  return { passed: true, status, steps };
}

// "Not for here": a resident saying it doesn't belong in their neighbourhood.
export function flagNotHere(user, post) {
  const steps = [];
  const first = user.name.split(' ')[0];
  const home = placeById(user.place_id);
  if (post.author.id === user.id) refuse(steps, 400, 'It is their own neigh', 'They can take it down instead.', 'That’s your own neigh. You can take it down instead.');
  const had = db.prepare('SELECT 1 FROM flags WHERE post_id = ? AND user_id = ?').get(post.id, user.id);
  if (had) {
    db.prepare('DELETE FROM flags WHERE post_id = ? AND user_id = ?').run(post.id, user.id);
    steps.push({ state: 'info', title: `${first} takes it back`, text: `One "not for here" fewer in ${home.name}.` });
  } else {
    db.prepare('INSERT INTO flags (post_id, user_id, place_id, created_at) VALUES (?, ?, ?, ?)').run(post.id, user.id, home.id, iso());
    // Changing their mind: their own pass, if they made one, goes too.
    db.prepare('DELETE FROM passes WHERE post_id = ? AND user_id = ?').run(post.id, user.id);
    steps.push({ state: 'info', title: `${first} says "not for here"`, text: `It cancels one pass in ${home.name}.` });
  }
  return { flagged: !had, status: settle(post, home.id, steps), steps };
}

// When the dials change, work out again which neighs have arrived where.
export function recountArrivals() {
  const groups = db.prepare('SELECT DISTINCT post_id, place_id FROM passes WHERE place_id IS NOT NULL').all();
  let arrived = 0;
  for (const g of groups) {
    const s = placeStatus(g.post_id, g.place_id);
    const place = placeById(g.place_id);
    if (!place) continue;
    if (s.arrived && s.all_time < s.needed) db.prepare('DELETE FROM arrivals WHERE post_id = ? AND place_id = ?').run(g.post_id, g.place_id);
    else if (!s.arrived && s.score >= s.needed) {
      db.prepare('INSERT OR IGNORE INTO arrivals (post_id, place_id, lat, lng, at) VALUES (?, ?, ?, ?, ?)').run(g.post_id, g.place_id, place.lat, place.lng, iso());
      arrived++;
    }
  }
  return arrived;
}
