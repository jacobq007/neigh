// Reporting and moderation.
//
// Neighbours report a neigh with a reason. Enough reports from different
// people hide it until a small jury of locals in good standing votes to keep
// or hide it; no single person can take a neigh down. Scams and threats go
// to an admin as well. A neigh hidden by a jury costs its author a strike:
// a pause, a longer pause, then suspension. Whoever gave a suspended person
// their key is told, and loses their own keys for a while if it keeps
// happening.
import { db, notify } from './db.js';
import { dayTimeLabel, iso, now } from './clock.js';
import { distanceKm, placeById } from './places.js';
import { refuse } from './passon.js';
import { rules } from './rules.js';

export const REASONS = {
  spam: 'Spam or an advert',
  rude: 'Rude or hateful',
  false: 'False or misleading',
  scam: 'A scam',
  unsafe: 'Threatening or unsafe',
};
// These also go straight to an admin.
const SERIOUS = ['scam', 'unsafe'];

export const caseFor = (postId) => db.prepare('SELECT * FROM cases WHERE post_id = ?').get(postId);

export function jurorsOf(caseId) {
  return db
    .prepare('SELECT j.user_id, j.vote, u.name, u.username, u.place_id FROM case_jurors j JOIN users u ON u.id = j.user_id WHERE j.case_id = ? ORDER BY j.rowid')
    .all(caseId)
    .map((j) => ({ ...j, place: placeById(j.place_id)?.name }));
}

export function reportStatus(postId) {
  const r = rules();
  const n = db.prepare('SELECT COUNT(*) AS n FROM reports WHERE post_id = ?').get(postId).n;
  const c = caseFor(postId);
  const hidden = !!db.prepare('SELECT hidden FROM posts WHERE id = ?').get(postId)?.hidden;
  return { reports: n, needed: r.report_hide, hidden, case: c ? { ...c, jurors: jurorsOf(c.id) } : null };
}

// Pick a jury: locals first, then people a little further out, never the
// author, the reporters, newcomers or anyone with a strike.
function seatJury(post, size, steps) {
  const r = rules();
  const cutoff = iso(now() - r.newcomer_days * 864e5);
  const pool = db
    .prepare(
      `SELECT id, name, place_id, lat, lng FROM users
       WHERE id != ? AND suspended_at IS NULL AND strikes = 0 AND access != 'lister' AND created_at <= ?
         AND id NOT IN (SELECT user_id FROM reports WHERE post_id = ?)`
    )
    .all(post.author.id, cutoff, post.id)
    .map((u) => ({ ...u, d: distanceKm(u.lat, u.lng, post.lat, post.lng), roll: Math.random() }));
  const pick = [];
  for (const [label, test] of [
    [`residents of ${post.place}`, (u) => u.place_id === post.place_id],
    ['neighbours within 3 km', (u) => u.d <= 3],
    ['neighbours across the city', () => true],
  ]) {
    const more = pool.filter((u) => test(u) && !pick.includes(u)).sort((a, b) => a.roll - b.roll).slice(0, size - pick.length);
    if (more.length) steps.push({ state: 'info', title: `Jury: ${more.length} from ${label}`, text: more.map((u) => u.name).join(', ') + '.' });
    pick.push(...more);
    if (pick.length >= size) break;
  }
  return pick;
}

function openCase(post, kind, reason, steps) {
  const r = rules();
  const existing = caseFor(post.id);
  if (existing) return existing;
  const info = db.prepare('INSERT INTO cases (post_id, kind, reason, opened_at) VALUES (?, ?, ?, ?)').run(post.id, kind, reason, iso());
  const id = Number(info.lastInsertRowid);
  if (kind === 'jury') {
    const jury = seatJury(post, r.jury_size, steps);
    if (jury.length < 3) {
      db.prepare("UPDATE cases SET kind = 'admin' WHERE id = ?").run(id);
      steps.push({ state: 'info', title: 'Too few neighbours for a jury', text: 'Fewer than three eligible neighbours, so an admin decides instead.' });
    } else {
      for (const j of jury) {
        db.prepare('INSERT INTO case_jurors (case_id, user_id) VALUES (?, ?)').run(id, j.id);
        notify({ userId: j.id, kind: 'review', postId: post.id, body: 'A reported neigh needs your vote: keep it, or hide it?' });
      }
      steps.push({ state: 'info', title: 'A jury is seated', text: `${jury.length} neighbours in good standing, picked at random. ${Math.floor(jury.length / 2) + 1} votes decide.` });
    }
  }
  if (caseFor(post.id).kind === 'admin') {
    for (const a of db.prepare('SELECT id FROM users WHERE is_admin = 1').all()) {
      notify({ userId: a.id, kind: 'review', postId: post.id, body: `A reported neigh needs an admin: ${REASONS[reason]?.toLowerCase() || reason}.` });
    }
  }
  return caseFor(post.id);
}

export function report(user, post, reason) {
  const r = rules();
  const steps = [];
  const first = user.name.split(' ')[0];
  if (!REASONS[reason]) refuse(steps, 400, 'No reason given', 'Pick a reason for the report.');
  if (post.author.id === user.id) refuse(steps, 400, 'It is their own neigh', 'They can take it down instead.', 'That’s your own neigh. You can take it down instead.');
  db.prepare(
    `INSERT INTO reports (post_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (post_id, user_id) DO UPDATE SET reason = excluded.reason`
  ).run(post.id, user.id, reason, iso());
  const n = db.prepare('SELECT COUNT(*) AS n FROM reports WHERE post_id = ?').get(post.id).n;
  steps.push({ state: 'info', title: `${first} reports it`, text: `Reason: ${REASONS[reason].toLowerCase()}. That is ${n} of the ${r.report_hide} reports needed to hide it.` });

  const existing = caseFor(post.id);
  if (existing && existing.status !== 'open') {
    steps.push({ state: 'info', title: 'Already decided', text: existing.status === 'kept' ? 'A review already kept this neigh. More reports do not hide it again.' : 'A review already hid this neigh.' });
    return { steps, status: reportStatus(post.id) };
  }
  if (SERIOUS.includes(reason) && !existing) {
    openCase(post, 'admin', reason, steps);
    steps.push({ state: 'info', title: 'Sent to an admin', text: 'Scams and threats go to an admin straight away, whatever the count.' });
  }
  if (n >= r.report_hide) {
    const hidden = db.prepare('SELECT hidden FROM posts WHERE id = ?').get(post.id).hidden;
    if (!hidden) {
      db.prepare('UPDATE posts SET hidden = 1 WHERE id = ?').run(post.id);
      steps.push({ state: 'no', title: 'Hidden until it is reviewed', text: `${n} different neighbours have reported it. Nobody sees it in a feed until the review is done.` });
      notify({ userId: post.author.id, kind: 'moderation', postId: post.id, body: 'Your neigh was reported and is hidden while neighbours review it.' });
    }
    if (!caseFor(post.id)) openCase(post, 'jury', reason, steps);
  } else {
    steps.push({ state: 'wait', title: 'Still visible', text: `${r.report_hide - n} more ${r.report_hide - n === 1 ? 'report' : 'reports'} and it is hidden for review.` });
  }
  return { steps, status: reportStatus(post.id) };
}

// A strike for the author: a pause, a longer pause, then suspension.
function penalise(authorId, steps) {
  const r = rules();
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(authorId);
  const strikes = u.strikes + 1;
  const first = u.name.split(' ')[0];
  if (strikes === 1) {
    const until = now() + r.pause_hours * 3600e3;
    db.prepare('UPDATE users SET strikes = ?, paused_until = ? WHERE id = ?').run(strikes, iso(until), u.id);
    steps.push({ state: 'no', title: `First strike for ${first}`, text: `They cannot post or chime in for ${r.pause_hours} hours, until ${dayTimeLabel(until)}.` });
    notify({ userId: u.id, kind: 'moderation', body: `A jury hid one of your neighs. You can post again after ${dayTimeLabel(until)}.` });
  } else if (strikes === 2) {
    const until = now() + r.pause_days * 864e5;
    db.prepare('UPDATE users SET strikes = ?, paused_until = ? WHERE id = ?').run(strikes, iso(until), u.id);
    steps.push({ state: 'no', title: `Second strike for ${first}`, text: `A ${r.pause_days}-day pause, until ${dayTimeLabel(until)}. One more and the account is suspended.` });
    notify({ userId: u.id, kind: 'moderation', body: `A second neigh of yours was hidden. You can post again after ${dayTimeLabel(until)}.` });
  } else {
    suspend(u, steps);
    db.prepare('UPDATE users SET strikes = ? WHERE id = ?').run(strikes, u.id);
  }
}

export function suspend(u, steps) {
  const first = u.name.split(' ')[0];
  db.prepare('UPDATE users SET suspended_at = ? WHERE id = ?').run(iso(), u.id);
  steps.push({ state: 'no', title: `${first} is suspended`, text: 'They can still read, but not post, chime in or pass on.' });
  notify({ userId: u.id, kind: 'moderation', body: 'Your account is suspended. You can read, but not post.' });
  if (!u.invited_by) return;
  const inviter = db.prepare('SELECT * FROM users WHERE id = ?').get(u.invited_by);
  const count = db.prepare('SELECT COUNT(*) AS n FROM users WHERE invited_by = ? AND suspended_at IS NOT NULL').get(inviter.id).n;
  notify({ userId: inviter.id, actorId: u.id, kind: 'moderation', body: 'joined with your key and has been suspended.' });
  if (count >= 2) {
    const until = now() + 30 * 864e5;
    db.prepare('UPDATE users SET keys_frozen_until = ? WHERE id = ?').run(iso(until), inviter.id);
    steps.push({ state: 'no', title: `${inviter.name.split(' ')[0]}'s keys are frozen`, text: `${count} people who joined with their key have been suspended, so they cannot hand out keys for 30 days.` });
  } else {
    steps.push({ state: 'info', title: 'The key giver is told', text: `${inviter.name} gave ${first} their key and is told about the suspension. A second one freezes their keys.` });
  }
}

function close(c, outcome, steps, by) {
  db.prepare('UPDATE cases SET status = ?, closed_at = ?, note = ? WHERE id = ?').run(outcome, iso(), by, c.id);
  const post = db.prepare('SELECT id, user_id FROM posts WHERE id = ?').get(c.post_id);
  if (outcome === 'hidden') {
    db.prepare('UPDATE posts SET hidden = 1 WHERE id = ?').run(post.id);
    steps.push({ state: 'no', title: 'The neigh stays hidden', text: `Decided by ${by}.` });
    penalise(post.user_id, steps);
  } else {
    db.prepare('UPDATE posts SET hidden = 0 WHERE id = ?').run(post.id);
    steps.push({ state: 'ok', title: 'The neigh is back', text: `Decided by ${by}. It shows in feeds again, and further reports will not hide it.` });
    notify({ userId: post.user_id, kind: 'moderation', postId: post.id, body: 'Neighbours reviewed your neigh and kept it. It is visible again.' });
  }
}

export function vote(user, caseId, choice) {
  const steps = [];
  const c = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
  if (!c) refuse(steps, 404, 'No such review', 'It may already be closed.');
  if (c.status !== 'open') refuse(steps, 400, 'Already decided', `This review ended: the neigh was ${c.status}.`);
  const seat = db.prepare('SELECT * FROM case_jurors WHERE case_id = ? AND user_id = ?').get(c.id, user.id);
  if (!seat) refuse(steps, 403, 'Not on this jury', 'Only the neighbours picked for this review can vote.', 'You’re not on the jury for this one.');
  const v = choice === 'hide' ? 'hide' : 'keep';
  db.prepare('UPDATE case_jurors SET vote = ?, voted_at = ? WHERE case_id = ? AND user_id = ?').run(v, iso(), c.id, user.id);
  const jurors = jurorsOf(c.id);
  const need = Math.floor(jurors.length / 2) + 1;
  const hide = jurors.filter((j) => j.vote === 'hide').length;
  const keep = jurors.filter((j) => j.vote === 'keep').length;
  steps.push({ state: 'info', title: `${user.name.split(' ')[0]} votes to ${v} it`, text: `${hide} to hide, ${keep} to keep, ${jurors.length - hide - keep} still to vote. ${need} decide.` });
  if (hide >= need) close(c, 'hidden', steps, `the jury, ${hide} to ${keep}`);
  else if (keep >= need) close(c, 'kept', steps, `the jury, ${keep} to ${hide}`);
  return { steps, status: reportStatus(c.post_id) };
}

export function adminDecide(admin, caseId, action) {
  const steps = [];
  const c = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
  if (!c) refuse(steps, 404, 'No such review', 'It may already be closed.');
  if (action === 'suspend') {
    const post = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(c.post_id);
    db.prepare("UPDATE cases SET status = 'hidden', closed_at = ?, note = ? WHERE id = ?").run(iso(), `admin ${admin.name}`, c.id);
    db.prepare('UPDATE posts SET hidden = 1 WHERE id = ?').run(c.post_id);
    suspend(db.prepare('SELECT * FROM users WHERE id = ?').get(post.user_id), steps);
  } else {
    close(c, action === 'hide' ? 'hidden' : 'kept', steps, `an admin (${admin.name})`);
  }
  return { steps, status: reportStatus(c.post_id) };
}

// Posting, chiming in and passing on all need an account in good standing.
export function assertCanSpeak(user, steps = []) {
  if (user.suspended_at) refuse(steps, 403, 'Suspended', 'This account is suspended. It can read, but not post.', 'Your account is suspended. You can read, but not post.');
  if (user.paused_until && user.paused_until > iso()) {
    const until = dayTimeLabel(Date.parse(user.paused_until));
    refuse(steps, 403, 'Paused', `A jury hid one of their neighs. They can post again after ${until}.`, `Neighbours hid one of your neighs, so posting is paused until ${until}.`);
  }
}

export function toggleMute(user, targetId) {
  if (targetId === user.id) return { muted: false };
  const had = db.prepare('SELECT 1 FROM mutes WHERE user_id = ? AND muted_id = ?').get(user.id, targetId);
  if (had) db.prepare('DELETE FROM mutes WHERE user_id = ? AND muted_id = ?').run(user.id, targetId);
  else db.prepare('INSERT INTO mutes (user_id, muted_id) VALUES (?, ?)').run(user.id, targetId);
  return { muted: !had };
}
