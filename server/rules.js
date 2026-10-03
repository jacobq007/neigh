// Every number the location, pass-on and moderation rules depend on, in one
// place. "model" switches the whole app between today's behaviour ("old":
// the feed follows your home, one pass carries a neigh to your neighbourhood)
// and the rules being tested ("new": the feed follows where you are, a neigh
// arrives only when enough residents pass it on).
//
// Values live in the settings table so the simulator can change them while
// the app is running. Each dial carries the range the simulator offers.
import { db } from './db.js';
import { setOffset } from './clock.js';
import { RINGS } from './places.js';

export const DEV = process.argv.includes('--dev');

export const DIALS = [
  { key: 'home_zone_km', group: 'Places', label: 'Home zone', unit: 'km', min: 0.4, max: 3, step: 0.1, def: 1.2, help: 'Within this distance of your home point, you are at home.' },
  { key: 'place_circle_km', group: 'Places', label: 'Neighbourhood circle', unit: 'km', min: 0, max: 3, step: 0.1, def: 0, help: 'How wide the simulator draws each neighbourhood. 0 draws each one halfway to its nearest neighbour.' },
  { key: 'city_km', group: 'Places', label: 'City zone', unit: 'km', min: 8, max: 60, step: 1, def: 20, help: 'Beyond this distance from the city centre you are outside the city: read and reply only.' },

  { key: 'switch_margin_m', group: 'Travelling', label: 'Switch margin', unit: 'm', min: 0, max: 1000, step: 50, def: 300, help: 'A new neighbourhood must be this much closer than the current one before the feed switches.' },
  { key: 'dwell_min', group: 'Travelling', label: 'Stay before switching', unit: 'min', min: 0, max: 15, step: 1, def: 2, help: 'It must stay the nearest for this long, across two readings.' },
  { key: 'max_speed_kmh', group: 'Travelling', label: 'Too fast to switch above', unit: 'km/h', min: 5, max: 80, step: 5, def: 25, help: 'Moving faster than this, you are passing through, not visiting.' },
  { key: 'reading_every_min', group: 'Travelling', label: 'Check location every', unit: 'min', min: 1, max: 15, step: 1, def: 3, help: 'How often the app reads location while it is open.' },
  { key: 'max_accuracy_m', group: 'Travelling', label: 'Ignore readings vaguer than', unit: 'm', min: 100, max: 2000, step: 100, def: 500, help: 'A reading less accurate than this is thrown away.' },
  { key: 'presence_ttl_min', group: 'Travelling', label: 'A reading lasts', unit: 'min', min: 5, max: 240, step: 5, def: 60, help: 'With no newer reading, the app goes back to treating you as at home.' },

  { key: 'visiting_posts_per_day', group: 'Posting', label: 'Neighs a day while visiting', unit: '', min: 0, max: 10, step: 1, def: 3, help: 'How many neighs you can post from a neighbourhood you are visiting.' },
  { key: 'newcomer_days', group: 'Posting', label: 'Newcomer period', unit: 'days', min: 0, max: 30, step: 1, def: 7, help: 'New accounts cannot post while visiting, their passes count half, and they cannot sit on a jury.' },

  { key: 'home_move_days', group: 'Moving home', label: 'Wait between home moves', unit: 'days', min: 0, max: 180, step: 5, def: 60, help: 'After the first-week correction, home can change once in this many days.' },
  { key: 'settle_days', group: 'Moving home', label: 'Settling-in period', unit: 'days', min: 0, max: 30, step: 1, def: 7, help: 'After a move you show as new, and cannot pass on or vouch.' },
  { key: 'move_wait_hours', group: 'Moving home', label: 'Wait to post from a new home', unit: 'hours', min: 0, max: 168, step: 12, def: 48, help: 'Lifted at once if your phone is seen at the new home.' },
  { key: 'work_move_days', group: 'Moving home', label: 'Wait between work-place changes', unit: 'days', min: 0, max: 90, step: 5, def: 30, help: 'How often the work or study place can change.' },

  { key: 'pass_min', group: 'Pass on', label: 'Fewest passes to arrive', unit: '', min: 1, max: 10, step: 1, def: 2, help: 'A small neighbourhood needs at least this many residents to pass a neigh on.' },
  { key: 'pass_max', group: 'Pass on', label: 'Most passes ever needed', unit: '', min: 1, max: 30, step: 1, def: 8, help: 'However big the neighbourhood, never more than this.' },
  { key: 'pass_window_hours', group: 'Pass on', label: 'Passes count for', unit: 'hours', min: 6, max: 168, step: 6, def: 48, help: 'Older passes stop counting towards arrival.' },
  { key: 'passes_per_day', group: 'Pass on', label: 'Passes a person gets a day', unit: '', min: 1, max: 20, step: 1, def: 5, help: 'A daily budget, so a pass is a considered choice.' },
  { key: 'town_places', group: 'Pass on', label: 'Neighbourhoods for talk of the town', unit: '', min: 2, max: 32, step: 1, def: 8, help: 'Arriving in this many neighbourhoods shows a neigh to the whole city.' },

  { key: 'report_hide', group: 'Reporting', label: 'Reports that hide a neigh', unit: '', min: 1, max: 10, step: 1, def: 3, help: 'This many different neighbours reporting hides it until a jury decides.' },
  { key: 'jury_size', group: 'Reporting', label: 'Neighbours on a jury', unit: '', min: 3, max: 9, step: 2, def: 5, help: 'Picked at random from locals in good standing. A majority decides.' },
  { key: 'pause_hours', group: 'Reporting', label: 'First pause', unit: 'hours', min: 1, max: 72, step: 1, def: 24, help: 'After a first neigh is hidden by a jury, its author cannot post for this long.' },
  { key: 'pause_days', group: 'Reporting', label: 'Second pause', unit: 'days', min: 1, max: 30, step: 1, def: 7, help: 'After a second. A third suspends the account.' },
];

db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
const read = db.prepare('SELECT value FROM settings WHERE key = ?');
const write = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
const getSetting = (key, fallback) => {
  const row = read.get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
};
export const setSetting = (key, value) => write.run(key, JSON.stringify(value));

// The feed widens through these rings (km). They can be changed in the
// simulator; the shared RINGS array is updated in place so every query sees
// the new values.
export const DEFAULT_RINGS = [...RINGS];
function validRings(v) {
  if (!Array.isArray(v) || v.length !== DEFAULT_RINGS.length) return null;
  const out = v.map((x) => Math.round(Number(x) * 10) / 10);
  if (out.some((x) => !Number.isFinite(x) || x <= 0 || x > 60)) return null;
  if (out.some((x, i) => i > 0 && x <= out[i - 1])) return null;
  return out;
}

// The new rules are on by default only in development. A deployed app stays
// on today's behaviour until it is switched on purpose (RULES_MODEL=new).
const DEFAULT_MODEL = process.env.RULES_MODEL === 'new' || process.env.RULES_MODEL === 'old' ? process.env.RULES_MODEL : DEV ? 'new' : 'old';

let cache = null;
export function rules() {
  if (cache) return cache;
  const stored = getSetting('rules', {});
  const out = { model: stored.model === 'old' || stored.model === 'new' ? stored.model : DEFAULT_MODEL };
  for (const d of DIALS) {
    const v = Number(stored[d.key]);
    out[d.key] = Number.isFinite(v) ? Math.min(d.max, Math.max(d.min, v)) : d.def;
  }
  // The most can never be below the fewest.
  out.pass_max = Math.max(out.pass_max, out.pass_min);
  out.rings = validRings(stored.rings) || DEFAULT_RINGS;
  RINGS.splice(0, RINGS.length, ...out.rings);
  cache = out;
  return out;
}

export function setRules(patch) {
  const next = { ...rules() };
  if (patch.model === 'old' || patch.model === 'new') next.model = patch.model;
  for (const d of DIALS) {
    if (patch[d.key] === undefined) continue;
    const v = Number(patch[d.key]);
    if (Number.isFinite(v)) next[d.key] = Math.min(d.max, Math.max(d.min, v));
  }
  if (patch.rings !== undefined) {
    const rings = validRings(patch.rings);
    if (!rings) throw Object.assign(new Error('Rings must be five distances in km, each bigger than the last, up to 60.'), { status: 400 });
    next.rings = rings;
  }
  setSetting('rules', next);
  cache = null;
  return rules();
}

export function resetRules() {
  setSetting('rules', { model: rules().model });
  cache = null;
  return rules();
}

export const isNew = () => rules().model === 'new';

// Apply stored rings as soon as the server starts.
rules();

// The simulator's clock survives a server restart (development only).
if (DEV) setOffset(getSetting('clock_offset', 0));
export function saveClockOffset(ms) {
  setOffset(ms);
  setSetting('clock_offset', Math.max(0, ms));
}
