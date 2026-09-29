// Standing: how much someone gives to their neighbourhood. Modelled on Google
// Maps Local Guides (points per contribution, levels at 15/75/250/500/1500…,
// a public badge from level 4), but weighted toward what makes a place
// better to live in: useful news, hosting, and actually showing up.
import { db } from './db.js';

export const LEVELS = [
  { level: 1, name: 'Newcomer', at: 0 },
  { level: 2, name: 'Neighbour', at: 15 },
  { level: 3, name: 'Regular', at: 75 },
  { level: 4, name: 'Familiar face', at: 250 },
  { level: 5, name: 'Local', at: 500 },
  { level: 6, name: 'Pillar', at: 1500 },
  { level: 7, name: 'Landmark', at: 5000 },
  { level: 8, name: 'Legend', at: 15000 },
];

export const EARN = [
  { key: 'neighs', label: 'Neighs posted', pts: 5 },
  { key: 'news', label: 'Local news shared', pts: 10 },
  { key: 'hosted', label: 'Meetups and events hosted', pts: 15 },
  { key: 'went', label: 'Meetups you showed up to', pts: 10 },
  { key: 'listings', label: 'Rentals and offers listed', pts: 5 },
  { key: 'chimes', label: 'Times you chimed in', pts: 2 },
  { key: 'nods', label: 'Nods on your neighs', pts: 1 },
  { key: 'passes', label: 'Times your neighs were passed on', pts: 3 },
  { key: 'keys', label: 'Neighbours who joined with your key', pts: 20 },
  { key: 'groups', label: 'Groups started', pts: 10 },
];

export const BADGES = [
  { key: 'crier', name: 'Town crier', desc: 'Shared 3+ pieces of local news', icon: 'news', earned: (c) => c.news >= 3 },
  { key: 'host', name: 'Host', desc: 'Hosted 2+ meetups', icon: 'flag', earned: (c) => c.hosted >= 2 },
  { key: 'shows-up', name: 'Shows up', desc: 'Went to 3+ meetups', icon: 'footsteps', earned: (c) => c.went >= 3 },
  { key: 'key-holder', name: 'Key holder', desc: '2+ neighbours joined with their key', icon: 'key', earned: (c) => c.keys >= 2 },
  { key: 'carrier', name: 'Word carrier', desc: 'Passed on 3+ neighs', icon: 'pass', earned: (c) => c.passed >= 3 },
  { key: 'good-neighbour', name: 'Good neighbour', desc: 'Got 50+ nods', icon: 'nod', earned: (c) => c.nods >= 50 },
  { key: 'shop', name: 'Local shop', desc: 'Runs a business on neigh', icon: 'shop', earned: (_c, u) => !!u.is_business },
];

const COUNT_SQL = `
SELECT
  (SELECT COUNT(*) FROM posts WHERE user_id = :u AND type = 'post') AS neighs,
  (SELECT COUNT(*) FROM posts WHERE user_id = :u AND type = 'news') AS news,
  (SELECT COUNT(*) FROM posts WHERE user_id = :u AND type = 'event') AS hosted,
  (SELECT COUNT(*) FROM posts WHERE user_id = :u AND type IN ('rental', 'business')) AS listings,
  (SELECT COUNT(*) FROM checkins WHERE user_id = :u) AS went,
  (SELECT COUNT(*) FROM comments WHERE user_id = :u) AS chimes,
  (SELECT COUNT(*) FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = :u AND l.user_id != :u) AS nods,
  (SELECT COUNT(*) FROM passes s JOIN posts p ON p.id = s.post_id WHERE p.user_id = :u AND s.user_id != :u) AS passes,
  (SELECT COUNT(*) FROM passes WHERE user_id = :u) AS passed,
  (SELECT COUNT(*) FROM users WHERE invited_by = :u) AS keys,
  (SELECT COUNT(*) FROM community_groups WHERE creator_id = :u) AS groups,
  (SELECT COUNT(DISTINCT v.user_id) FROM post_views v JOIN posts p ON p.id = v.post_id WHERE p.user_id = :u) AS seen`;

export function standingFor(user) {
  const c = db.prepare(COUNT_SQL).get({ u: user.id });
  const points = EARN.reduce((sum, e) => sum + c[e.key] * e.pts, 0);
  const current = [...LEVELS].reverse().find((l) => points >= l.at);
  const next = LEVELS.find((l) => l.at > points) || null;
  const progress = next ? (points - current.at) / (next.at - current.at) : 1;

  // How far this person's word has carried: for each neigh, the furthest
  // anyone passed it from where it started.
  const travelled = db
    .prepare(
      `SELECT MAX(dist_km(p.lat, p.lng, s.lat, s.lng)) AS km FROM posts p
       JOIN passes s ON s.post_id = p.id WHERE p.user_id = ? GROUP BY p.id`
    )
    .all(user.id)
    .reduce((sum, r) => sum + r.km, 0);

  return {
    points,
    level: current.level,
    name: current.name,
    next,
    progress: Math.round(progress * 100) / 100,
    earn: EARN.map((e) => ({ ...e, count: c[e.key], total: c[e.key] * e.pts })),
    levels: LEVELS,
    badges: BADGES.filter((b) => b.earned(c, user)).map(({ key, name, desc, icon }) => ({ key, name, desc, icon })),
    impact: { seen: c.seen, travelled: Math.round(travelled * 10) / 10, nods: c.nods, went: c.went, hosted: c.hosted },
  };
}

// Compact version for cards next to a name: level only.
export function levelFor(userId) {
  const c = db.prepare(COUNT_SQL).get({ u: userId });
  const points = EARN.reduce((sum, e) => sum + c[e.key] * e.pts, 0);
  const current = [...LEVELS].reverse().find((l) => points >= l.at);
  return { level: current.level, name: current.name, points };
}
