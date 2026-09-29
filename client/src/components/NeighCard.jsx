import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { fullStamp, haptic, km, plural, rupees, timeAgo, waLink } from '../lib/format.js';
import { W } from '../lib/words.js';
import Avatar from './Avatar.jsx';
import Count from './Count.jsx';
import { Icon } from './icons.jsx';
import { MeetupDetails, RsvpBar, Ticket, styleLabel } from './Meetup.jsx';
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
  if (post.type === 'business') {
    return (
      <span className="kicker">
        <Icon name="shop" size={13} strokeWidth={2} /> Offer
      </span>
    );
  }
  return (
    <span className="kicker">
      <Icon name={post.extra.style === 'meet' ? 'cup' : 'ticket'} size={13} strokeWidth={2} /> {styleLabel(post)}
    </span>
  );
}

function Contact({ post }) {
  const { showToast } = useApp();
  if (!post.contact) {
    return (
      <Link className="pill-btn" to={`/n/${post.id}#chimes`} onClick={(e) => e.stopPropagation()}>
        <Icon name="chime" size={16} /> Ask here
      </Link>
    );
  }
  // Sample accounts carry made-up numbers; never let them dial a stranger.
  const guard = (e) => {
    e.stopPropagation();
    if (post.author.is_sample) {
      e.preventDefault();
      showToast('Sample listing. On real neighs this opens WhatsApp or calls the owner directly.');
    }
  };
  return (
    <span className="contact">
      <a className="pill-btn wa" href={waLink(post.contact, `Hi! I saw your neigh "${post.title || post.text.slice(0, 40)}".`)} target="_blank" rel="noreferrer" onClick={guard}>
        <Icon name="message" size={16} /> WhatsApp
      </a>
      <a className="pill-btn" href={`tel:+91${post.contact}`} onClick={guard} aria-label="Call">
        <Icon name="phone" size={16} />
      </a>
    </span>
  );
}

function RentalSpec({ post }) {
  const x = post.extra;
  const available = x.available && (/^immediately$/i.test(x.available) ? 'Available now' : `Available ${x.available.replace(/^From/, 'from')}`);
  return (
    <div className="spec">
      <div className="spec-head">
        <span className="spec-price">
          {rupees(post.price)}
          <small>/month</small>
        </span>
        {x.bhk && <span className="spec-chip">{x.bhk}</span>}
      </div>
      <div className="spec-title">{post.title}</div>
      <div className="spec-facts">{[x.furnishing, available, x.tenants].filter(Boolean).join(' · ')}</div>
      <div className="spec-foot">
        <span className="spec-zero">
          <Icon name="shield" size={14} /> No brokerage
        </span>
        <Contact post={post} />
      </div>
    </div>
  );
}

function OfferSpec({ post }) {
  const a = post.author;
  return (
    <div className="spec offer">
      {post.title && <div className="spec-title">{post.title}</div>}
      <div className="spec-foot">
        <Link to={`/u/${a.username}`} className="spec-biz" onClick={(e) => e.stopPropagation()}>
          <Icon name="shop" size={14} /> {a.business_name || a.name}
        </Link>
        <Contact post={post} />
      </div>
      <span className="spec-zero">
        <Icon name="shield" size={14} /> No commission, deal with them directly
      </span>
    </div>
  );
}

export default function NeighCard({ post: initial, onDeleted, onChange, full = false }) {
  const { me, center, showToast } = useApp();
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
    const fresh = await act('pass', (p) => ({ passed: !p.passed, pass_count: p.pass_count + (p.passed ? -1 : 1) }), ['passed', 'pass_count', 'travelled']);
    if (fresh) showToast(was ? 'Taken back.' : `Passed on to ${me.place}.`);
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

  // Tapping the neigh opens it, unless you tapped something inside it.
  const open = (e) => {
    if (full || e.target.closest('a,button,input,textarea,label')) return;
    if (window.getSelection()?.toString()) return;
    navigate(`/n/${post.id}`);
  };

  const a = post.author;
  const name = a.is_business && a.business_name ? a.business_name : a.name;

  return (
    <article className={`neigh${full ? ' full' : ''}`} onClick={open}>
      {(post.via || post.group) && (
        <div className="neigh-context">
          {post.via ? (
            <>
              <Icon name="pass" size={14} strokeWidth={2} />
              {post.via.me ? (
                'You passed this on'
              ) : (
                <>
                  <Link to={`/u/${post.via.username}`}>{post.via.name}</Link> passed this on
                </>
              )}
            </>
          ) : (
            <>
              <Icon name="users" size={14} strokeWidth={2} />
              <Link to={`/g/${post.group.id}`}>{post.group.name}</Link>
            </>
          )}
        </div>
      )}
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
          {post.image && <img className="neigh-photo" src={post.image} alt="" loading="lazy" />}
          {post.type === 'event' && (
            <>
              <Ticket post={post} />
              <RsvpBar post={post} onRsvp={rsvp} onCheckin={checkin} />
            </>
          )}
          {post.type === 'rental' && <RentalSpec post={post} />}
          {post.type === 'business' && <OfferSpec post={post} />}

          <div className="neigh-where">
            <Icon name="pin" size={13} strokeWidth={2} />
            <span>
              {post.place} · {km(post.dist)}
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
          {full && post.type === 'event' && <MeetupDetails post={post} />}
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
                  ? `It will stop reaching ${me.place} through you.`
                  : `Neighbours around you will see it, with a note that it came from you. That’s how word travels${post.travelled ? ` — this one has gone ${km(post.travelled)} so far` : ''}.`}
              </p>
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
          {post.mine && (
            <button className="danger" onClick={remove}>
              <Icon name="trash" size={20} /> Take down
            </button>
          )}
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
