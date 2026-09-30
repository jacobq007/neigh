// Where you are, and keeping the neighbourhood civil: location readings,
// the work or study place, reports, "not for here", jury reviews, the admin
// queue and mutes.
import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';
import { REASONS, adminDecide, jurorsOf, report, toggleMute, vote } from '../moderation.js';
import { setWork } from '../moves.js';
import { flagNotHere } from '../passon.js';
import { jitter } from '../places.js';
import { applyReading, presenceOf } from '../presence.js';
import { getPost, privateUser } from '../queries.js';
import { centerFrom, fail, locationFrom, toInt } from '../util.js';

const r = Router();
r.use(requireAuth);

// The phone says where it is. Only ever sent while the app is open, and
// already rounded to about 100 m on the phone.
r.post('/presence', (req, res) => {
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) fail(400, 'No location in that reading.');
  const out = applyReading(req.user, { lat, lng, accuracy: Number(req.body.accuracy) || 50 });
  res.json({ presence: presenceOf(out.user), switched: out.switched, me: privateUser(out.user) });
});

// Set, change or clear the work or study place.
r.put('/me/work', requireMember, (req, res) => {
  if (req.body.clear) return res.json(privateUser(setWork(req.user, null).user));
  const loc = locationFrom(req.body) || fail(400, 'Pick a neighbourhood.');
  const point = loc.exact ? { lat: loc.lat, lng: loc.lng } : jitter(loc.lat, loc.lng, 250);
  res.json(privateUser(setWork(req.user, point).user));
});

const loadPost = (req) => getPost(toInt(req.params.id), req.user, centerFrom(req)) || fail(404, 'This neigh was taken down.');

// Report a neigh, or say it isn't for this neighbourhood.
r.post('/posts/:id/report', requireMember, (req, res) => {
  const post = loadPost(req);
  if (req.body.reason === 'not_here') {
    const out = flagNotHere(req.user, post);
    return res.json({ flagged: out.flagged, status: out.status });
  }
  const out = report(req.user, post, req.body.reason);
  res.json({ reported: true, status: out.status });
});
r.get('/report/reasons', (_req, res) => res.json(REASONS));

r.post('/users/:username/mute', requireMember, (req, res) => {
  const u = db.prepare('SELECT id FROM users WHERE username = ?').get(String(req.params.username).toLowerCase());
  if (!u) fail(404, 'No neighbour with that username.');
  res.json(toggleMute(req.user, u.id));
});

const shapeCase = (c, req) => {
  const jurors = jurorsOf(c.id);
  const reasons = db.prepare('SELECT reason, COUNT(*) AS n FROM reports WHERE post_id = ? GROUP BY reason ORDER BY n DESC').all(c.post_id);
  return {
    id: c.id,
    kind: c.kind,
    status: c.status,
    opened_at: c.opened_at,
    closed_at: c.closed_at,
    note: c.note,
    reasons: reasons.map((x) => ({ reason: x.reason, label: REASONS[x.reason] || x.reason, count: x.n })),
    size: jurors.length,
    hide: jurors.filter((j) => j.vote === 'hide').length,
    keep: jurors.filter((j) => j.vote === 'keep').length,
    my_vote: jurors.find((j) => j.user_id === req.user.id)?.vote || null,
    post: getPost(c.post_id, req.user, centerFrom(req)),
  };
};

// Reviews waiting for this neighbour's vote, and the ones they've decided.
r.get('/review', requireMember, (req, res) => {
  const rows = db
    .prepare(
      `SELECT c.* FROM cases c JOIN case_jurors j ON j.case_id = c.id
       WHERE j.user_id = ? ORDER BY c.status = 'open' DESC, c.opened_at DESC LIMIT 30`
    )
    .all(req.user.id);
  res.json(rows.map((c) => shapeCase(c, req)).filter((c) => c.post));
});

r.post('/review/:id', requireMember, (req, res) => {
  const out = vote(req.user, toInt(req.params.id), req.body.vote);
  res.json({ status: out.status });
});

const requireAdmin = (req, _res, next) => (req.user.is_admin ? next() : fail(403, 'Admins only.'));

r.get('/admin/cases', requireAdmin, (req, res) => {
  const rows = db.prepare("SELECT * FROM cases ORDER BY status = 'open' DESC, kind = 'admin' DESC, opened_at DESC LIMIT 60").all();
  res.json(rows.map((c) => shapeCase(c, req)).filter((c) => c.post));
});

r.post('/admin/cases/:id', requireAdmin, (req, res) => {
  const action = ['keep', 'hide', 'suspend'].includes(req.body.action) ? req.body.action : fail(400, 'Keep, hide or suspend.');
  const out = adminDecide(req.user, toInt(req.params.id), action);
  res.json({ status: out.status });
});

export default r;
