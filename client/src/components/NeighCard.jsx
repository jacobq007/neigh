import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { GROUPS } from '../lib/features.js';
import { fullStamp, haptic, km, plural, timeAgo } from '../lib/format.js';
import { W } from '../lib/words.js';
import Avatar from './Avatar.jsx';
import Count from './Count.jsx';
import { Icon } from './icons.jsx';
import { ListingSpec } from './Market.jsx';
import { Invite, MeetupDetails, TicketTeaser, styleLabel } from './Meetup.jsx';
import OfferCard from './Offer.jsx';
import { Sheet } from './ui.jsx';

// @mentions become links to the neighbour's page.
function RichText({ text }) {
  const parts = text.split(/(@[a-z0-9_.]{3,20})/gi);
  return parts.map((part, i) =>
    i % 2 ? (
      <Link key={i} to={`/u/${part.slice(1).toLowerCase()}`} className="mention" onClick={(e) => e.stopPropagation()}>
        {part}
      </Link>
    ) : (
      part
    )
  );
}

function Kicker({ post }) {
  if (post.type === 'post') return null;
  if (post.type === 'news') {
    return post.extra.alert ? (
      <span className="kicker alert">
        <Icon name="alert" size={13} strokeWidth={2} /> Heads-up
      </span>
    ) : (
      <span className="kicker">
        <Icon name="news" size={13} strokeWidth={2} /> Local news
      </span>
    );
  }
  if (post.type === 'rental') {
    return (
      <span className="kicker">
        <Icon name="house" size={13} strokeWidth={2} /> For rent
      </span>
    );
  }
  if (post.type === 'item') {
    return (
      <span className="kicker">
        <Icon name={post.extra.mode === 'free' ? 'gift' : 'tag'} size={13} strokeWidth={2} /> {post.extra.mode === 'free' ? 'Free to a good home' : post.extra.mode === 'swap' ? 'Up for a swap' : 'For sale'}
      </span>
    );
  }
  if (post.type === 'business') {
    return (
      <span className="kicker">
        <Icon name="shop" size={13} strokeWidth={2} /> {post.extra.kind === 'drop' ? 'Drop' : 'Offer'}
      </span>
    );
  }
  return (
    <span className="kicker">
      <Icon name={post.extra.style === 'meet' ? 'cup' : 'ticket'} size={13} strokeWidth={2} /> {styleLabel(post)}
    </span>
  );
}

// Where a neigh was posted, when that was a group: the group's own mark and
// name, and a way in if you're not a member yet.
function GroupTag({ group, onJoined }) {
  const { showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const join = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    try {
      await api(`/groups/${group.id}/join`, { method: 'POST' });
      haptic(12);
      onJoined();
      showToast(`You’re in ${group.name}.`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Link to={`/g/${group.id}`} className="group-tag">
      <span className="group-tag-mark">
        <Icon name={group.icon || 'circle'} size={14} strokeWidth={2} />
      </span>
      <span className="group-tag-text">
        Posted in <strong>{group.name}</strong>
      </span>
      {!group.member && (
        <button type="button" className="group-tag-join" onClick={join} disabled={busy}>
          Join
        </button>
      )}
    </Link>
  );
}

export default function NeighCard({ post: initial, onDeleted, onChange, full = false, inGroup = false }) {
  const { me, center, showToast, isNew } = useApp();
  const navigate = useNavigate();
  const [post, setPost] = useState(initial);
  const [sheet, setSheet] = useState(null);
  useEffect(() => setPost(initial), [initial]);
  // Let a parent that holds this neigh (its own page) know when it changes.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    if (post !== initial) onChangeRef.current?.(post);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post]);

  // Optimistic toggle. Each action only ever writes its own fields, so taps in
  // quick succession can't overwrite each other.
  const act = async (path, flip, fields, body) => {
    const pick = (p) => Object.fromEntries(fields.map((k) => [k, p[k]]));
    const before = pick(post);
    setPost((p) => ({ ...p, ...flip(p) }));
    try {
      const fresh = await api(withCenter(`/posts/${post.id}/${path}`, center), { method: 'POST', body });
      setPost((p) => ({ ...p, ...pick(fresh) }));
      return fresh;
    } catch (err) {
      setPost((p) => ({ ...p, ...before }));
      showToast(err.message, 'error');
      return null;
    }
  };

  const nod = () => {
    haptic();
    act('nod', (p) => ({ nodded: !p.nodded, nod_count: p.nod_count + (p.nodded ? -1 : 1) }), ['nodded', 'nod_count']);
  };
  const pass = async () => {
    setSheet(null);
    haptic(12);
    const was = post.passed;
    const fresh = await act('pass', (p) => ({ passed: !p.passed, pass_count: p.pass_count + (p.passed ? -1 : 1) }), ['passed', 'pass_count', 'travelled', 'reached', 'pass_status', 'arrivals']);
    if (!fresh) return;
    const st = fresh.pass_status;
    if (was) showToast('Taken back.');
    else if (!st) showToast(`Passed on to ${me.place}.`);
    // New rules: it arrives once enough of your neighbours have passed it on.
    else if (st.arrived) showToast(`Passed on. It has reached ${st.place}.`);
    else {
      const more = Math.ceil(st.needed - st.score);
      showToast(`Passed on. ${more} more ${more === 1 ? 'neighbour' : 'neighbours'} from ${st.place} and it arrives.`);
    }
  };

  // Reporting, "not for here" and muting, from the More menu.
  const sendReport = async (reason) => {
    setSheet(null);
    try {
      await api(`/posts/${post.id}/report`, { method: 'POST', body: { reason } });
      showToast(reason === 'not_here' ? `Noted: not for ${me.place}.` : 'Reported. Thank you for looking out.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  const mute = async () => {
    setSheet(null);
    try {
      const out = await api(`/users/${post.author.username}/mute`, { method: 'POST' });
      showToast(out.muted ? `You won’t see ${post.author.name.split(' ')[0]}’s neighs any more.` : 'Unmuted.');
      if (out.muted) onDeleted?.(post.id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  const rsvp = (status) => {
    haptic();
    act(
      'rsvp',
      (p) => ({
        my_rsvp: status,
        going_count: p.going_count + (status === 'going') - (p.my_rsvp === 'going'),
        maybe_count: p.maybe_count + (status === 'maybe') - (p.my_rsvp === 'maybe'),
      }),
      ['my_rsvp', 'going_count', 'maybe_count', 'going_preview', 'first_timers', 'spots_left', 'venue_hidden', 'extra'],
      { status }
    );
  };
  const checkin = () => {
    haptic(15);
    act('checkin', (p) => ({ checked_in: true, here_count: p.here_count + 1 }), ['checked_in', 'here_count', 'went_total']);
  };

  const url = `${window.location.origin}/n/${post.id}`;
  const copyLink = async () => {
    setSheet(null);
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link copied.');
    } catch {
      showToast(url);
    }
  };
  const shareOut = () => {
    setSheet(null);
    navigator.share?.({ title: post.title || `${post.author.name} on neigh`, text: post.title || post.text.slice(0, 90), url }).catch(() => {});
  };
  const remove = async () => {
    if (!window.confirm('Take this neigh down? This can’t be undone.')) return;
    try {
      await api(`/posts/${post.id}`, { method: 'DELETE' });
      setSheet(null);
      showToast('Taken down.');
      onDeleted?.(post.id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const listing = post.type === 'rental' || post.type === 'item';
  // Tapping the neigh opens it (a listing opens in the Market), unless you
  // tapped something inside it.
  const open = (e) => {
    if (full || e.target.closest('a,button,input,textarea,label')) return;
    if (window.getSelection()?.toString()) return;
    navigate(listing ? `/l/${post.id}` : `/n/${post.id}`);
  };

  const a = post.author;
  const name = a.is_business && a.business_name ? a.business_name : a.name;

  return (
    <article className={`neigh${full ? ' full' : ''}`} onClick={open}>
      {post.via && (
        <div className={`neigh-context${post.via.kind === 'town' ? ' town' : ''}`}>
          <Icon name={post.via.kind === 'town' ? 'sparkle' : 'pass'} size={14} strokeWidth={2} />
          {post.via.kind === 'town' ? (
            <span>
              Talk of the town · it has reached {post.via.places} neighbourhoods
            </span>
          ) : post.via.kind === 'arrival' ? (
            // Enough residents here passed it on for it to arrive.
            <span>
              Passed on by {[post.via.me && 'you', ...post.via.names].filter(Boolean).join(', ')}
              {post.via.count > post.via.names.length + (post.via.me ? 1 : 0) ? ` and ${post.via.count - post.via.names.length - (post.via.me ? 1 : 0)} others` : ''} in {post.via.place}
            </span>
          ) : post.via.me ? (
            'You passed this on'
          ) : (
            <>
              <Link to={`/u/${post.via.username}`}>{post.via.name}</Link> passed this on
            </>
          )}
        </div>
      )}
      {post.hidden && post.mine && (
        <div className="neigh-context hidden-note">
          <Icon name="shield" size={14} strokeWidth={2} /> Hidden from feeds while neighbours review it
        </div>
      )}
      {GROUPS && post.group && !inGroup && <GroupTag group={post.group} onJoined={() => setPost((p) => ({ ...p, group: { ...p.group, member: true } }))} />}
      <div className="neigh-grid">
        <Avatar user={a} size={full ? 46 : 42} link />
        <div className="neigh-main">
          <header className="neigh-head">
            <Link to={`/u/${a.username}`} className="neigh-name">
              {name}
            </Link>
            {a.is_business && <Icon name="shop" size={13} className="biz-mark" />}
            <span className="neigh-handle">@{a.username}</span>
            {!full && (
              <>
                <span className="neigh-dot">·</span>
                <time dateTime={post.created_at}>{timeAgo(post.created_at)}</time>
              </>
            )}
            <button className="icon-btn xs neigh-more" onClick={() => setSheet('more')} aria-label="More">
              <Icon name="more" size={18} />
            </button>
          </header>

          <Kicker post={post} />
          {post.text && (
            <p className="neigh-text">
              <RichText text={post.text} />
            </p>
          )}
          {post.image && !listing && <img className="neigh-photo" src={post.image} alt="" loading="lazy" />}
          {post.type === 'event' &&
            (post.extra.ticketed ? <TicketTeaser post={post} /> : <Invite post={post} meName={me.name} onRsvp={rsvp} onCheckin={checkin} />)}
          {listing && <ListingSpec post={post} />}
          {post.type === 'business' && post.shop && <OfferCard post={post} showShop={false} onChange={setPost} />}

          <div className="neigh-where">
            <Icon name="pin" size={13} strokeWidth={2} />
            <span>
              {post.place} · {km(post.dist)}
              {post.extra?.visiting_from ? ` · visiting from ${post.extra.visiting_from}` : ''}
            </span>
            {post.travelled > 0 && (
              <span className="travelled">
                <Icon name="travel" size={13} strokeWidth={2} /> travelled {km(post.travelled)}
              </span>
            )}
          </div>

          {full && (
            <div className="neigh-stamp">
              <span>{fullStamp(post.created_at)}</span>
              {post.views != null && (
                <span>
                  <strong>{post.views}</strong> {post.views === 1 ? 'neighbour has' : 'neighbours have'} seen this
                </span>
              )}
            </div>
          )}

          <footer className={`acts${full ? ' labelled' : ''}`}>
            <button className={`act act-nod${post.nodded ? ' on' : ''}`} onClick={nod} aria-pressed={post.nodded} aria-label={W.nod}>
              <Icon name="nod" key={post.nodded ? 'y' : 'n'} size={20} />
              {full && <span className="act-word">{post.nodded ? 'Nodded' : W.nod}</span>}
              <Count value={post.nod_count} />
            </button>
            <Link className="act act-chime" to={`/n/${post.id}#chimes`} aria-label={W.chime}>
              <Icon name="chime" size={20} />
              {full && <span className="act-word">{W.chime}</span>}
              <Count value={post.chime_count} />
            </Link>
            <button className={`act act-pass${post.passed ? ' on' : ''}`} onClick={() => setSheet('pass')} aria-pressed={post.passed} aria-label={W.pass}>
              <Icon name="pass" key={post.passed ? 'y' : 'n'} size={20} />
              {full && <span className="act-word">{post.passed ? 'Passed on' : W.pass}</span>}
              <Count value={post.pass_count} />
            </button>
            {!full && post.views != null && (
              <span className="act act-views" title="Neighbours who’ve seen this">
                <Icon name="views" size={18} />
                <Count value={post.views} />
              </span>
            )}
          </footer>
          {full && post.type === 'event' && !post.extra.ticketed && <MeetupDetails post={post} />}
        </div>
      </div>

      <Sheet open={sheet === 'pass'} onClose={() => setSheet(null)}>
        <div className="pass-sheet">
          <span className="pass-mark">
            <Icon name="pass" size={30} />
          </span>
          {post.mine ? (
            <>
              <h3>Your neigh starts here</h3>
              <p>
                It already reaches {post.place} first. When neighbours pass it on, it travels to theirs
                {post.travelled > 0 ? ` — so far, ${km(post.travelled)}.` : '.'}
              </p>
            </>
          ) : (
            <>
              <h3>{post.passed ? 'Take back your pass?' : `Pass on to ${me.place}`}</h3>
              <p>
                {post.passed
                  ? isNew
                    ? `${me.place} will have one pass fewer.`
                    : `It will stop reaching ${me.place} through you.`
                  : isNew
                    ? `A pass says “${me.place} should hear this”. When enough of your neighbours pass it on too, it shows up there${me.presence?.kind === 'visiting' ? `. It counts for home, even while you’re in ${me.presence.place}` : ''}.`
                    : `Neighbours around you will see it, with a note that it came from you. That’s how word travels${post.travelled ? ` — this one has gone ${km(post.travelled)} so far` : ''}.`}
              </p>
              {isNew && post.pass_status && !post.pass_status.arrived && post.pass_status.score > 0 && (
                <p className="pass-progress">
                  {post.pass_status.score} of {post.pass_status.needed} in {post.pass_status.place} so far
                </p>
              )}
              <button className={`btn block ${post.passed ? 'soft' : 'primary'}`} onClick={pass}>
                {post.passed ? 'Take it back' : W.pass}
              </button>
            </>
          )}
          <div className="sheet-split">or send it outside neigh</div>
          <div className="out-row">
            <a className="out" href={`https://wa.me/?text=${encodeURIComponent(`${post.title || post.text.slice(0, 120)} ${url}`)}`} target="_blank" rel="noreferrer" onClick={() => setSheet(null)}>
              <Icon name="message" size={22} />
              WhatsApp
            </a>
            <button className="out" onClick={copyLink}>
              <Icon name="link" size={22} />
              Copy link
            </button>
            {typeof navigator.share === 'function' && (
              <button className="out" onClick={shareOut}>
                <Icon name="share" size={22} />
                More
              </button>
            )}
          </div>
        </div>
      </Sheet>

      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)}>
        <div className="menu-list">
          <button onClick={copyLink}>
            <Icon name="link" size={20} /> Copy link
          </button>
          <Link to={`/u/${a.username}`} onClick={() => setSheet(null)}>
            <Icon name="users" size={20} /> {name}’s page
          </Link>
          {!post.mine && (
            <>
              {isNew && (
                <button onClick={() => sendReport('not_here')}>
                  <Icon name="pin" size={20} /> Not for {me.place}
                </button>
              )}
              <button onClick={mute}>
                <Icon name="close" size={20} /> Mute {a.name.split(' ')[0]}
              </button>
              <button onClick={() => setSheet('report')}>
                <Icon name="flag" size={20} /> Report…
              </button>
            </>
          )}
          {post.mine && (
            <button className="danger" onClick={remove}>
              <Icon name="trash" size={20} /> Take down
            </button>
          )}
        </div>
      </Sheet>

      <Sheet open={sheet === 'report'} onClose={() => setSheet(null)} title="What’s wrong with it?">
        <div className="menu-list">
          {[
            ['spam', 'Spam or an advert'],
            ['rude', 'Rude or hateful'],
            ['false', 'False or misleading'],
            ['scam', 'A scam'],
            ['unsafe', 'Threatening or unsafe'],
          ].map(([reason, label]) => (
            <button key={reason} onClick={() => sendReport(reason)}>
              {label}
            </button>
          ))}
          <p className="report-note">
            A few reports from different neighbours hide a neigh until a small jury of locals decides. No single person can take one down.
          </p>
        </div>
      </Sheet>
    </article>
  );
}

// A small quoted neigh, for timelines and activity.
export function NeighQuote({ post }) {
  return (
    <Link to={`/n/${post.id}`} className="quote">
      <span className="quote-head">
        <Avatar user={post.author} size={18} />
        <strong>{post.author.business_name || post.author.name}</strong>
        <span className="dim">· {timeAgo(post.created_at)}</span>
      </span>
      {post.title && post.type !== 'post' && <strong className="quote-title">{post.title}</strong>}
      {post.text && <span className="quote-text">{post.text}</span>}
      <span className="quote-meta">
        <Icon name="nod" size={13} /> {post.nod_count}
        <Icon name="chime" size={13} /> {post.chime_count}
        <Icon name="pass" size={13} /> {post.pass_count}
        {post.travelled > 0 && <span>· travelled {km(post.travelled)}</span>}
      </span>
    </Link>
  );
}

export const neighsCount = (n) => plural(n, W.post, W.posts);
