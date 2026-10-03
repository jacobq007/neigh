// The simulator's API. Development only (mounted when the server runs with
// --dev): it makes a crowd of simulated people in the same database the app
// uses, moves them, has them post, pass on and report, and moves the rules
// clock, all through the very same functions the app calls. Every action
// returns the steps the rules took, in plain words.
import { Router } from 'express';
import { db, tx } from '../db.js';
import { issueToken } from '../auth.js';
import { dayTimeLabel, getOffset, iso, now, timeLabel } from '../clock.js';
import { REASONS, adminDecide, assertCanSpeak, caseFor, report, reportStatus, vote } from '../moderation.js';
import { moveHome, setWork } from '../moves.js';
import { arrivalsOf, flagNotHere, passOn, placeStatus, recountArrivals, thresholdFor } from '../passon.js';
import { CITY, PLACES, RINGS, distanceKm, jitter, nearestPlace, placeById } from '../places.js';
import { postingOptions, postingOrigin } from '../posting.js';
import { applyReading, feedPoint, homeMoveRule, isNewcomer, isSettling, presenceOf, workOf } from '../presence.js';
import { feedRing, getPost } from '../queries.js';
import { DIALS, resetRules, rules, saveClockOffset, setRules } from '../rules.js';
import { dist } from '../zone.js';

const r = Router();

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const findUser = db.prepare('SELECT * FROM users WHERE id = ?');
const person = (id) => {
  const u = findUser.get(Number(id));
  if (!u) {
    const err = new Error('No such person. The crowd may have been rebuilt.');
    err.status = 404;
    throw err;
  }
  return u;
};
// Run a rule. A refusal is a result, not a failure: return it with its steps.
const attempt = (fn) => {
  try {
    return { ok: true, ...fn() };
  } catch (err) {
    if (!err.steps) throw err;
    return { ok: false, error: err.message, steps: err.steps };
  }
};

// How far each neighbourhood's centre is from its nearest neighbour: half of
// that is the circle the simulator draws for it.
const SPACING = Object.fromEntries(
  PLACES.map((p) => [p.id, Math.min(...PLACES.filter((q) => q.id !== p.id).map((q) => distanceKm(p.lat, p.lng, q.lat, q.lng)))])
);
const placeIndex = Object.fromEntries(PLACES.map((p, i) => [p.id, i]));
const STATE = { home: 0, work: 1, visiting: 2, away: 3 };

const clockInfo = () => ({ now: now(), offset_min: Math.round(getOffset() / 60e3), label: dayTimeLabel(now()) });

function placesInfo() {
  const counts = Object.fromEntries(db.prepare('SELECT place_id, COUNT(*) AS n FROM users WHERE suspended_at IS NULL GROUP BY place_id').all().map((x) => [x.place_id, x.n]));
  const fixed = rules().place_circle_km;
  return PLACES.map((p) => {
    const t = thresholdFor(p.id);
    const radius = fixed > 0 ? fixed : SPACING[p.id] / 2;
    return { id: p.id, name: p.name, lat: p.lat, lng: p.lng, radius_km: Math.round(radius * 100) / 100, residents: counts[p.id] || 0, needed: t.needed };
  });
}

r.get('/sim/config', (_req, res) => {
  res.json({
    rules: rules(),
    dials: DIALS,
    clock: clockInfo(),
    city: CITY,
    rings: RINGS,
    places: placesInfo(),
    reasons: REASONS,
    crowd: db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_sim = 1').get().n,
    sample: db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_sim = 0').get().n,
  });
});

r.post('/sim/rules', (req, res) => {
  const next = req.body.reset ? resetRules() : setRules(req.body.patch || {});
  recountArrivals();
  res.json({ rules: next, places: placesInfo() });
});

r.post('/sim/clock', (req, res) => {
  if (req.body.reset) {
    // Back to the real time. Readings stamped in the simulated future would
    // look fresh for ever, so everyone is sent home.
    saveClockOffset(0);
    db.exec('UPDATE users SET here_lat = NULL, here_lng = NULL, here_acc = NULL, here_at = NULL, zone_kind = NULL, zone_place_id = NULL, zone_since = NULL, cand_place_id = NULL, cand_since = NULL');
    // Anything that happened in the simulated future goes, and waits that
    // were counting from it are cleared.
    const real = new Date().toISOString();
    for (const [table, col] of [['posts', 'created_at'], ['passes', 'created_at'], ['flags', 'created_at'], ['reports', 'created_at'], ['cases', 'opened_at'], ['arrivals', 'at']]) {
      db.prepare(`DELETE FROM ${table} WHERE ${col} > ?`).run(real);
    }
    db.prepare('UPDATE users SET settle_until = NULL, post_hold_until = NULL, paused_until = NULL WHERE 1 = 1').run();
    db.prepare('UPDATE users SET home_set_at = created_at WHERE home_set_at > ?').run(real);
    db.prepare('UPDATE users SET work_set_at = created_at WHERE work_set_at > ?').run(real);
    trips.clear();
  } else {
    saveClockOffset(getOffset() + clamp(Number(req.body.advance_min) || 0, 0, 60 * 24 * 365) * 60e3);
  }
  res.json({ clock: clockInfo() });
});

// ── The crowd ───────────────────────────────────────────────────────

const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Arjun', 'Reyansh', 'Krish', 'Ishaan', 'Dhruv', 'Kabir', 'Rudra', 'Parth', 'Yash', 'Harsh', 'Jay', 'Meet', 'Nirav', 'Chirag', 'Hardik', 'Mihir', 'Tirth', 'Ananya', 'Diya', 'Isha', 'Kavya', 'Riya', 'Saanvi', 'Aditi', 'Pooja', 'Nisha', 'Hetal', 'Khushi', 'Mansi', 'Dhara', 'Krupa', 'Janvi', 'Tanvi', 'Shreya', 'Zoya', 'Farah', 'Meera'];
const LAST = ['Shah', 'Patel', 'Mehta', 'Desai', 'Joshi', 'Trivedi', 'Pandya', 'Bhatt', 'Vyas', 'Parmar', 'Chauhan', 'Rana', 'Modi', 'Soni', 'Thakkar', 'Gandhi', 'Dave', 'Raval', 'Solanki', 'Pathan', 'Sheikh', 'Qureshi', 'Nair', 'Iyer', 'Vora', 'Amin', 'Doshi', 'Jani', 'Kothari', 'Majmudar'];
const NEIGHS = [
  'Power cut on our street since the morning. Does anyone know when it is back?',
  'The new chai stall near the corner in {place} is worth the walk.',
  'Lost: a grey cat with a blue collar, last seen near the garden in {place}.',
  'Water tanker is coming at 5 PM today. Keep your buckets ready.',
  'Anyone up for badminton this evening? The court in {place} is free after 7.',
  'Found a set of keys on a red lanyard outside the bakery. Tell me what is on it and it is yours.',
  'Road work on the main road till Friday. Take the inner lane.',
  'Our society is collecting old books for the school library this weekend.',
  'Looking for a plumber who actually shows up. Recommendations?',
  'Garba practice tonight, 8:30, society ground. Beginners welcome.',
  'The street light near the temple has been out for a week. I have complained; please do too.',
  'Fresh jalebi at the corner shop till they run out.',
  'Does anyone have a ladder I could borrow for an hour?',
  'Stray dog with a limp near the bus stop in {place}. Calling the animal helpline now.',
  'Morning walk group leaves the garden gate at 6:15. Join us.',
  'Carpool to the university from {place}, weekdays 8 AM. Two seats free.',
  'The mural on the school wall is finished. Go and have a look.',
  'Selling nothing, asking nothing: just saying the evening breeze in {place} is lovely today.',
  'Tuition teacher needed for class 8 maths, evenings.',
  'Blood donation camp at the community hall on Sunday, 9 to 1.',
  'Whoever returned my wallet to the security cabin: thank you.',
  'Kite string is still hanging over the lane from last season. Careful on two-wheelers.',
  'Open mic at the café this Friday. Eight slots.',
  'Auto strike tomorrow, I hear. Plan your commute.',
];
// Where people tend to work or study.
const WORK_HUBS = ['navrangpura', 'ellisbridge', 'satellite', 'prahlad-nagar', 'bodakdev', 'thaltej', 'old-city', 'vastrapur', 'usmanpura', 'shahibaug', 'maninagar', 'gota'];

function wipeCrowd() {
  db.exec('DELETE FROM users WHERE is_sim = 1');
  trips.clear();
}

function makeCrowd(n, neighsPer100) {
  const weights = PLACES.map((p) => clamp(2.4 / SPACING[p.id], 0.5, 2));
  const total = weights.reduce((a, b) => a + b, 0);
  const choosePlace = () => {
    let x = Math.random() * total;
    for (let i = 0; i < PLACES.length; i++) {
      x -= weights[i];
      if (x <= 0) return PLACES[i];
    }
    return PLACES[0];
  };
  const stamp = Date.now().toString(36);
  const base = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  const insertUser = db.prepare(
    `INSERT INTO users (username, name, password_hash, bio, place_id, lat, lng, invite_code, is_sim, created_at,
       work_place_id, work_lat, work_lng, work_set_at, home_set_at)
     VALUES (?, ?, '!', '', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`
  );
  const insertPost = db.prepare(
    `INSERT INTO posts (user_id, type, text, extra, lat, lng, place_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const day = 864e5;
  const people = [];
  tx(() => {
    for (let i = 0; i < n; i++) {
      const place = choosePlace();
      const home = jitter(place.lat, place.lng, SPACING[place.id] * 550);
      const homePlace = nearestPlace(home.lat, home.lng);
      const newcomer = Math.random() < 0.12;
      const created = iso(now() - (newcomer ? Math.random() * 6 : 30 + Math.random() * 370) * day);
      let work = null;
      if (Math.random() < 0.35) {
        const hub = placeById(pick(WORK_HUBS));
        const at = jitter(hub.lat, hub.lng, 400);
        if (distanceKm(at.lat, at.lng, home.lat, home.lng) > 1.5) work = { ...at, place: nearestPlace(at.lat, at.lng) };
      }
      const name = `${pick(FIRST)} ${pick(LAST)}`;
      const info = insertUser.run(
        `sim_${stamp}_${base + i}`, name, homePlace.id, home.lat, home.lng, `SIM${stamp}${i}`.toUpperCase(), created,
        work?.place.id ?? null, work?.lat ?? null, work?.lng ?? null, work ? created : null, created
      );
      people.push({ id: Number(info.lastInsertRowid), home, place: homePlace });
    }
    const posts = Math.round((n * neighsPer100) / 100);
    for (let i = 0; i < posts; i++) {
      const a = pick(people);
      const at = jitter(a.home.lat, a.home.lng, 350);
      const news = Math.random() < 0.2;
      insertPost.run(
        a.id, news ? 'news' : 'post', pick(NEIGHS).replace('{place}', a.place.name), JSON.stringify(news ? { alert: false } : {}),
        at.lat, at.lng, nearestPlace(at.lat, at.lng).id, iso(now() - Math.random() * 40 * 3600e3)
      );
    }
  });
  return people.length;
}

r.post('/sim/crowd', (req, res) => {
  const n = clamp(Math.round(Number(req.body.n) || 1000), 0, 5000);
  const per100 = clamp(Number(req.body.neighs_per_100) || 40, 0, 300);
  wipeCrowd();
  if (n) makeCrowd(n, per100);
  recountArrivals();
  res.json({ crowd: n, places: placesInfo() });
});

r.delete('/sim/crowd', (_req, res) => {
  wipeCrowd();
  res.json({ crowd: 0, places: placesInfo() });
});

// Everyone, as compact rows: [id, lat, lng, home place, state, simulated?].
// lat/lng is where they are now if the app has a live reading, else home.
function peopleRows(ids) {
  const ttl = iso(now() - rules().presence_ttl_min * 60e3);
  const rows = ids
    ? db.prepare(`SELECT id, lat, lng, place_id, here_lat, here_lng, here_at, zone_kind, is_sim FROM users WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids)
    : db.prepare('SELECT id, lat, lng, place_id, here_lat, here_lng, here_at, zone_kind, is_sim FROM users').all();
  return rows.map((u) => {
    const live = u.here_at && u.here_at >= ttl;
    return [u.id, live ? u.here_lat : u.lat, live ? u.here_lng : u.lng, placeIndex[u.place_id] ?? 0, live ? STATE[u.zone_kind] ?? 0 : 0, u.is_sim];
  });
}
r.get('/sim/people', (_req, res) => res.json({ people: peopleRows() }));

function personInfo(u) {
  const home = placeById(u.place_id);
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    is_sim: !!u.is_sim,
    home: { place_id: home.id, place: home.name, lat: u.lat, lng: u.lng },
    work: workOf(u),
    age_days: Math.floor((now() - Date.parse(u.created_at)) / 864e5),
    newcomer: isNewcomer(u),
    settling_until: isSettling(u) ? u.settle_until : null,
    post_hold_until: u.post_hold_until && u.post_hold_until > iso() ? u.post_hold_until : null,
    strikes: u.strikes,
    paused_until: u.paused_until && u.paused_until > iso() ? u.paused_until : null,
    suspended: !!u.suspended_at,
    home_rule: homeMoveRule(u),
    passes_today: db.prepare('SELECT COUNT(*) AS n FROM passes WHERE user_id = ? AND created_at >= ?').get(u.id, iso(now() - 864e5)).n,
  };
}

const brief = (p) => ({
  id: p.id,
  type: p.type,
  text: (p.title ? `${p.title}. ` : '') + p.text,
  author: p.author.business_name || p.author.name,
  place: p.place,
  place_id: p.place_id,
  lat: p.lat,
  lng: p.lng,
  dist: p.dist,
  created_at: p.created_at,
  visiting_from: p.extra?.visiting_from || null,
  pass_count: p.pass_count,
  reached: p.reached,
  hidden: p.hidden,
  why: !p.via
    ? `Posted ${dist(p.dist)} away, in ${p.place}`
    : p.via.kind === 'town'
      ? `Talk of the town: it has arrived in ${p.via.places} neighbourhoods`
      : p.via.kind === 'arrival'
        ? `Arrived in ${p.via.place}: ${p.via.count} residents passed it on`
        : `${p.via.name} passed it on`,
  via: p.via?.kind || null,
});

// What one person sees right now, and why.
function viewOf(u) {
  const rl = rules();
  const center = feedPoint(u);
  const here = presenceOf(u);
  const rings = RINGS.map((km, ring) => {
    if (ring === 0) {
      const posts = feedRing({ me: u, center, ring, offset: 0, limit: 80, type: 'all' });
      return { km, count: posts.length, posts: posts.map(brief) };
    }
    return { km, count: feedRing({ me: u, center, ring, offset: 0, limit: 2000, type: 'all', bare: true }).length };
  });
  const notes = [];
  if (rl.model === 'old') {
    notes.push('Today’s rules: the feed always starts from home, wherever they are. To see another area they look around by hand, and they can post anywhere in the city.');
  } else {
    if (u.here_at && !here.live) notes.push(`Their last reading is ${here.age_min} min old. A reading lasts ${rl.presence_ttl_min} min, so the app treats them as at home until the phone reports again.`);
    if (!u.here_at) notes.push('No location reading yet, so the app treats them as at home.');
    if (here.candidate) notes.push(`${here.candidate.place} is waiting to become their zone: nearest for ${here.candidate.waited_min} min, needs ${rl.dwell_min}.`);
  }
  return {
    model: rl.model,
    person: personInfo(u),
    presence: here,
    center: { lat: center.lat, lng: center.lng, kind: center.kind, name: center.name },
    rings,
    posting: rl.model === 'new' ? postingOptions(u) : [{ from: 'anywhere', ok: true, place: 'any neighbourhood in the city' }],
    notes,
    clock: clockInfo(),
  };
}

r.get('/sim/view', (req, res) => res.json(viewOf(person(req.query.user_id))));
r.get('/sim/token/:id', (req, res) => res.json({ token: issueToken(person(req.params.id).id) }));

// ── Moving someone ──────────────────────────────────────────────────

const advance = (min) => saveClockOffset(getOffset() + min * 60e3);

// One reading where they were dropped. With `settle`, the clock then runs on
// and the app checks again (as it would, every few minutes while open) until
// the zone settles.
r.post('/sim/reading', (req, res) => {
  let u = person(req.body.user_id);
  const rl = rules();
  const reading = { lat: Number(req.body.lat), lng: Number(req.body.lng), accuracy: Number(req.body.accuracy) || 40 };
  let out = applyReading(u, reading);
  const steps = [...out.steps];
  u = out.user;
  if (req.body.settle) {
    for (let i = 0; i < 6 && u.cand_place_id; i++) {
      advance(rl.reading_every_min);
      steps.push({ state: 'info', title: `${rl.reading_every_min} minutes later`, text: `The app checks location again; it does this every ${rl.reading_every_min} min while open. It is now ${timeLabel(now())}.`, gap: true });
      out = applyReading(u, reading);
      // The first line ("a reading arrives") would only repeat itself.
      steps.push(...out.steps.slice(1));
      u = out.user;
    }
  }
  res.json({ ok: true, steps, view: viewOf(u), row: peopleRows([u.id])[0] });
});

// A trip: readings along the way at the app's usual interval, at a chosen
// speed, then a pause at the destination for the zone to settle.
r.post('/sim/travel', (req, res) => {
  let u = person(req.body.user_id);
  const rl = rules();
  const speed = clamp(Number(req.body.speed_kmh) || 20, 2, 120);
  const here = presenceOf(u);
  const from = here.live ? { lat: here.lat, lng: here.lng } : { lat: u.lat, lng: u.lng };
  const to = { lat: Number(req.body.lat), lng: Number(req.body.lng) };
  const total = distanceKm(from.lat, from.lng, to.lat, to.lng);
  // Keep a long trip to a sensible number of readings.
  const every = Math.max(rl.reading_every_min, Math.ceil(((total / speed) * 60) / 40));
  const hops = Math.max(1, Math.ceil(total / ((speed * every) / 60)));
  const legs = [];
  let last = null;
  // The starting point is a reading too, so speed can be worked out.
  if (!here.live) applyReading(u, { ...from, accuracy: 40 });
  u = findUser.get(u.id);
  const note = (out, point, label) => {
    const p = presenceOf(out.user);
    const tail = out.steps[out.steps.length - 1];
    legs.push({ time: timeLabel(now()), lat: point.lat, lng: point.lng, kind: p.kind, place: p.place, switched: out.switched, title: tail.title, state: tail.state, label });
  };
  for (let i = 1; i <= hops; i++) {
    const f = i / hops;
    const point = { lat: from.lat + (to.lat - from.lat) * f, lng: from.lng + (to.lng - from.lng) * f };
    advance(every);
    last = applyReading(u, { ...point, accuracy: 40 });
    u = last.user;
    note(last, point, i === hops ? 'arrives' : 'on the way');
  }
  const steps = [
    { state: 'info', title: `A ${dist(total)} trip at ${speed} km/h`, text: `${hops} location ${hops === 1 ? 'reading' : 'readings'}, one every ${every} min, as the app would take them while open.` },
  ];
  for (let i = 0; i < 4 && (u.cand_place_id || i === 0); i++) {
    advance(rl.reading_every_min);
    last = applyReading(u, { ...to, accuracy: 40 });
    u = last.user;
    note(last, to, 'staying');
    if (!u.cand_place_id) break;
  }
  steps.push({ state: 'info', title: 'At the destination', text: `They stop. The readings that follow, ${rl.reading_every_min} min apart, are shown below; the last one in full:`, gap: true });
  steps.push(...last.steps);
  res.json({ ok: true, steps, legs, view: viewOf(u), row: peopleRows([u.id])[0] });
});

r.post('/sim/home', (req, res) => {
  const u = person(req.body.user_id);
  const out = attempt(() => moveHome(u, { lat: Number(req.body.lat), lng: Number(req.body.lng) }));
  res.json({ ...out, user: undefined, view: viewOf(person(u.id)), row: peopleRows([u.id])[0], places: placesInfo() });
});

r.post('/sim/work', (req, res) => {
  const u = person(req.body.user_id);
  const out = attempt(() => setWork(u, req.body.clear ? null : { lat: Number(req.body.lat), lng: Number(req.body.lng) }));
  res.json({ ...out, user: undefined, view: viewOf(person(u.id)) });
});

// ── Posting ─────────────────────────────────────────────────────────

function postAs(u, from, text, type = 'post') {
  const steps = [];
  assertCanSpeak(u, steps);
  let at;
  let extra = {};
  if (rules().model === 'new') {
    const origin = postingOrigin(u, from);
    steps.push(...origin.steps);
    at = jitter(origin.lat, origin.lng, 350);
    extra = origin.extra;
  } else {
    // Today's rules: anywhere they choose. The simulator posts where they stand.
    const here = presenceOf(u);
    const p = here.live ? { lat: here.lat, lng: here.lng } : { lat: u.lat, lng: u.lng };
    at = jitter(p.lat, p.lng, 350);
    steps.push({ state: 'ok', title: 'Posted where they chose', text: 'Today’s rules let anyone post to any neighbourhood in the city, with no check that they are there.' });
  }
  if (type === 'news') extra = { ...extra, alert: false };
  const place = nearestPlace(at.lat, at.lng);
  const body = text || pick(NEIGHS).replace('{place}', place.name);
  const info = db
    .prepare('INSERT INTO posts (user_id, type, text, extra, lat, lng, place_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(u.id, type, body, JSON.stringify(extra), at.lat, at.lng, place.id, iso());
  steps.push({ state: 'ok', title: `The neigh is out in ${place.name}`, text: `“${body}”${extra.visiting_from ? ` It is marked "visiting from ${extra.visiting_from}".` : ''}` });
  return { steps, post_id: Number(info.lastInsertRowid), place: place.name };
}

r.post('/sim/post', (req, res) => {
  const u = person(req.body.user_id);
  const out = attempt(() => postAs(u, req.body.from, String(req.body.text || '').slice(0, 300), req.body.type === 'news' ? 'news' : 'post'));
  res.json({ ...out, view: viewOf(person(u.id)) });
});

// ── A neigh: passing on, flagging, reporting ────────────────────────

const loadPost = (id, viewer) => {
  const v = viewer || db.prepare('SELECT * FROM users ORDER BY id LIMIT 1').get();
  const p = getPost(Number(id), v, { lat: v.lat, lng: v.lng });
  if (!p) {
    const err = new Error('That neigh is gone.');
    err.status = 404;
    throw err;
  }
  return p;
};

// Where a neigh stands everywhere it has been voted on.
function postInfo(id, viewer) {
  const p = loadPost(id, viewer);
  const places = db
    .prepare('SELECT place_id FROM passes WHERE post_id = ? AND place_id IS NOT NULL UNION SELECT place_id FROM flags WHERE post_id = ? UNION SELECT place_id FROM arrivals WHERE post_id = ?')
    .all(p.id, p.id, p.id)
    .map((x) => x.place_id);
  if (viewer && !places.includes(viewer.place_id) && viewer.place_id !== p.place_id) places.push(viewer.place_id);
  return {
    post: brief(p),
    author_id: p.author.id,
    origin: { place_id: p.place_id, place: p.place },
    arrivals: arrivalsOf(p.id),
    town: arrivalsOf(p.id).length >= rules().town_places,
    places: places.map((pid) => placeStatus(p.id, pid)).sort((a, b) => b.score - a.score),
    report: reportStatus(p.id),
  };
}

r.get('/sim/post/:id', (req, res) => res.json(postInfo(req.params.id, req.query.user_id ? person(req.query.user_id) : null)));

// Neighs near a point, for the map and the list.
r.get('/sim/neighs', (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const km = clamp(Number(req.query.km) || 3, 0.5, 40);
  const rows = db
    .prepare(
      `SELECT p.id, p.lat, p.lng, p.place_id, p.text, p.title, p.type, p.hidden, p.created_at, u.name,
         (SELECT COUNT(*) FROM passes s WHERE s.post_id = p.id) AS passes,
         (SELECT COUNT(*) FROM arrivals a WHERE a.post_id = p.id) AS reached,
         dist_km(?, ?, p.lat, p.lng) AS d
       FROM posts p JOIN users u ON u.id = p.user_id
       WHERE p.type IN ('post', 'news') AND dist_km(?, ?, p.lat, p.lng) <= ?
       ORDER BY p.created_at DESC LIMIT 400`
    )
    .all(lat, lng, lat, lng, km);
  res.json(rows.map((x) => ({ id: x.id, lat: x.lat, lng: x.lng, place: placeById(x.place_id)?.name, text: (x.title ? `${x.title}. ` : '') + x.text, author: x.name, passes: x.passes, reached: x.reached, hidden: !!x.hidden, created_at: x.created_at, d: Math.round(x.d * 10) / 10 })));
});

// k residents of a neighbourhood who haven't acted on this neigh yet.
function residents(placeId, k, postId, table, exclude = []) {
  return db
    .prepare(
      `SELECT * FROM users WHERE place_id = ? AND suspended_at IS NULL
         AND id NOT IN (SELECT user_id FROM ${table} WHERE post_id = ?)
         AND id NOT IN (${exclude.map(() => '?').join(',') || 'NULL'})
       ORDER BY RANDOM() LIMIT ?`
    )
    .all(placeId, postId, ...exclude, k);
}

r.post('/sim/pass', (req, res) => {
  const post = loadPost(req.body.post_id);
  const steps = [];
  // One named person, or k residents of a neighbourhood.
  const who = req.body.user_id ? [person(req.body.user_id)] : residents(req.body.place_id, clamp(Number(req.body.k) || 1, 1, 50), post.id, 'passes', [post.author.id]);
  if (!who.length) steps.push({ state: 'no', title: 'Nobody left to pass it on', text: `Every resident of ${placeById(req.body.place_id)?.name} has already passed it on.` });
  if (rules().model === 'old') {
    for (const u of who) {
      db.prepare('INSERT OR IGNORE INTO passes (post_id, user_id, lat, lng, place_id, weight, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(post.id, u.id, u.lat, u.lng, u.place_id, iso());
      steps.push({ state: 'ok', title: `${u.name} passes it on`, text: `Today’s rules: that alone puts it at the top of the feed for everyone near ${u.name.split(' ')[0]}'s home in ${placeById(u.place_id).name}.` });
    }
    return res.json({ ok: true, steps, post: postInfo(post.id) });
  }
  let explained = false;
  for (const u of who) {
    const out = attempt(() => passOn(u, post));
    if (!out.ok) {
      steps.push(...out.steps.slice(-1).map((s) => ({ ...s, title: `${u.name}: ${s.title}` })));
      continue;
    }
    // Explain the threshold once, then one line per person.
    if (!explained) {
      steps.push(...out.steps.filter((s) => s.title.startsWith('How many') || s.title.startsWith('Whose')));
      explained = true;
    }
    const tail = out.steps[out.steps.length - 1];
    steps.push({ state: tail.state, title: `${u.name} passes it on${isNewcomer(u) ? ' (a newcomer: counts half)' : ''}`, text: `${tail.title}. ${tail.text}` });
    const town = out.steps.find((s) => s.title === 'Talk of the town');
    if (town && tail !== town) steps.push(town);
  }
  res.json({ ok: true, steps, post: postInfo(post.id), places: placesInfo() });
});

r.post('/sim/flag', (req, res) => {
  const post = loadPost(req.body.post_id);
  const steps = [];
  const who = req.body.user_id ? [person(req.body.user_id)] : residents(req.body.place_id, clamp(Number(req.body.k) || 1, 1, 50), post.id, 'flags', [post.author.id]);
  for (const u of who) {
    const out = attempt(() => flagNotHere(u, post));
    steps.push(...out.steps);
  }
  res.json({ ok: true, steps, post: postInfo(post.id) });
});

r.post('/sim/report', (req, res) => {
  const post = loadPost(req.body.post_id);
  const reason = REASONS[req.body.reason] ? req.body.reason : 'spam';
  const steps = [];
  // Locals first: people living in the neigh's own neighbourhood.
  let who = req.body.user_id ? [person(req.body.user_id)] : residents(post.place_id, clamp(Number(req.body.k) || 1, 1, 20), post.id, 'reports', [post.author.id]);
  if (!who.length) who = db.prepare('SELECT * FROM users WHERE id != ? AND id NOT IN (SELECT user_id FROM reports WHERE post_id = ?) ORDER BY RANDOM() LIMIT ?').all(post.author.id, post.id, clamp(Number(req.body.k) || 1, 1, 20));
  for (const u of who) {
    const out = attempt(() => report(u, post, reason));
    steps.push(...out.steps);
  }
  res.json({ ok: true, steps, post: postInfo(post.id) });
});

// The jury votes: `hide` of them to hide it, the rest to keep it, in turn,
// stopping as soon as a majority is reached.
r.post('/sim/jury', (req, res) => {
  const c = caseFor(Number(req.body.post_id));
  const steps = [];
  if (!c) return res.json({ ok: false, error: 'No review is open for this neigh.', steps: [{ state: 'no', title: 'No review open', text: 'A neigh is reviewed once enough neighbours report it.' }] });
  if (c.kind === 'admin' || req.body.admin) {
    const admin = db.prepare('SELECT * FROM users WHERE is_admin = 1 LIMIT 1').get() || db.prepare('SELECT * FROM users LIMIT 1').get();
    const out = attempt(() => adminDecide(admin, c.id, ['keep', 'hide', 'suspend'].includes(req.body.action) ? req.body.action : 'hide'));
    return res.json({ ok: out.ok, steps: out.steps, post: postInfo(c.post_id) });
  }
  let hide = clamp(Number(req.body.hide) || 0, 0, 99);
  const seats = db.prepare('SELECT user_id FROM case_jurors WHERE case_id = ? AND vote IS NULL').all(c.id);
  for (const s of seats) {
    if (caseFor(c.post_id).status !== 'open') break;
    const out = attempt(() => vote(person(s.user_id), c.id, hide-- > 0 ? 'hide' : 'keep'));
    steps.push(...out.steps);
  }
  res.json({ ok: true, steps, post: postInfo(c.post_id) });
});

// ── Letting the city run by itself ──────────────────────────────────
// Each tick moves the clock on. A few people set off somewhere (work, or
// another neighbourhood), stay a while and come home; a few post; a few pass
// on something they came across. Some neighs are simply more interesting
// than others, which is what lets them cross thresholds.

const trips = new Map(); // user id -> { to, speed, stay_until, homeward }
const appeal = (postId) => ((postId * 2654435761) % 1000) / 1000;

r.post('/sim/tick', (req, res) => {
  const minutes = clamp(Number(req.body.minutes) || 3, 1, 120);
  const activity = clamp(Number(req.body.activity ?? 0.5), 0, 1);
  const hold = new Set((req.body.hold || []).map(Number));
  advance(minutes);
  const rl = rules();
  const events = [];
  const moved = new Set();
  const crowd = db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_sim = 1').get().n;
  const share = (rate) => {
    const x = crowd * rate * activity * (minutes / 3);
    return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0);
  };
  const randomPeople = (k) => (k > 0 ? db.prepare('SELECT * FROM users WHERE is_sim = 1 AND suspended_at IS NULL ORDER BY RANDOM() LIMIT ?').all(k) : []);

  // Setting off.
  for (const u of randomPeople(Math.min(share(0.004), 40))) {
    if (trips.has(u.id) || hold.has(u.id) || trips.size > 150) continue;
    const spot = pick(PLACES);
    const to = u.work_lat != null && Math.random() < 0.6 ? { lat: u.work_lat, lng: u.work_lng } : jitter(spot.lat, spot.lng, 500);
    trips.set(u.id, { to, speed: pick([5, 18, 22, 30, 38]), homeward: false, stay_until: null });
  }
  // Everyone already travelling moves along, with a reading where they are.
  for (const [id, t] of trips) {
    if (hold.has(id)) continue;
    let u = findUser.get(id);
    if (!u) {
      trips.delete(id);
      continue;
    }
    const here = presenceOf(u);
    const from = here.live ? { lat: here.lat, lng: here.lng } : { lat: u.lat, lng: u.lng };
    const left = distanceKm(from.lat, from.lng, t.to.lat, t.to.lng);
    const step = (t.speed * minutes) / 60;
    let point = t.to;
    if (t.stay_until == null && left > step) {
      const f = step / left;
      point = { lat: from.lat + (t.to.lat - from.lat) * f, lng: from.lng + (t.to.lng - from.lng) * f };
    } else if (t.stay_until == null) {
      t.stay_until = now() + (20 + Math.random() * 90) * 60e3;
    }
    const before = here.kind + (here.place_id || '');
    const out = applyReading(u, { ...point, accuracy: 30 + Math.random() * 60 });
    moved.add(id);
    const after = presenceOf(out.user);
    if (out.switched && before !== after.kind + (after.place_id || '')) {
      events.push({
        icon: after.kind === 'visiting' ? 'pin' : 'house',
        user_id: id,
        text: after.kind === 'visiting' ? `${u.name}, from ${placeById(u.place_id).name}, is now in ${after.place}` : after.kind === 'work' ? `${u.name} is at work in ${after.place}` : `${u.name} is back home in ${placeById(u.place_id).name}`,
      });
    }
    if (t.stay_until != null && now() >= t.stay_until) {
      if (t.homeward) trips.delete(id);
      else Object.assign(t, { to: { lat: u.lat, lng: u.lng }, homeward: true, stay_until: null });
    }
  }

  // Posting, from wherever they are allowed to.
  for (const u of randomPeople(Math.min(share(0.0015), 12))) {
    if (hold.has(u.id)) continue;
    const from = presenceOf(u).kind === 'visiting' ? 'here' : 'home';
    const out = attempt(() => postAs(u, from));
    if (out.ok) events.push({ icon: 'wave', user_id: u.id, post_id: out.post_id, text: `${u.name} posted in ${out.place}${from === 'here' ? `, visiting from ${placeById(u.place_id).name}` : ''}` });
  }

  // Passing on: someone comes across a neigh from further away.
  const since = iso(now() - rl.pass_window_hours * 3600e3);
  for (const u of randomPeople(Math.min(share(0.02), 60))) {
    if (hold.has(u.id)) continue;
    const found = db
      .prepare(
        `SELECT id, user_id FROM posts WHERE type IN ('post', 'news') AND hidden = 0 AND created_at >= ? AND user_id != ?
           AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?
           AND id NOT IN (SELECT post_id FROM passes WHERE user_id = ?)
         ORDER BY RANDOM() LIMIT 6`
      )
      .all(since, u.id, u.lat - 0.06, u.lat + 0.06, u.lng - 0.065, u.lng + 0.065, u.id);
    // Of what they came across, the most interesting one, if it is interesting enough.
    const best = found.sort((a, b) => appeal(b.id) - appeal(a.id))[0];
    if (!best || Math.random() > (appeal(best.id) > 0.8 ? 0.9 : 0.05)) continue;
    if (rl.model === 'old') {
      db.prepare('INSERT OR IGNORE INTO passes (post_id, user_id, lat, lng, place_id, weight, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(best.id, u.id, u.lat, u.lng, u.place_id, iso());
      continue;
    }
    const out = attempt(() => passOn(u, loadPost(best.id, u)));
    if (out.ok && out.status.just_arrived) {
      events.push({ icon: 'pass', post_id: best.id, text: `A neigh arrived in ${out.status.place}: ${out.status.passes} residents passed it on` });
      if (out.steps.some((s) => s.title === 'Talk of the town')) events.push({ icon: 'sparkle', post_id: best.id, text: 'A neigh became the talk of the town' });
    }
  }

  res.json({ clock: clockInfo(), events, rows: moved.size ? peopleRows([...moved]) : [], travelling: trips.size });
});

// Anything a rule refuses without steps, or a missing person or neigh.
// eslint-disable-next-line no-unused-vars
r.use('/sim', (err, _req, res, _next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: err.message });
});

export default r;
