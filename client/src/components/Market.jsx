import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { km, rupees } from '../lib/format.js';
import { OUTCOME, daysAgo, homeLine, hoursLeft, priceLabel, thingLine } from '../lib/market.js';
import Avatar from './Avatar.jsx';
import { Icon } from './icons.jsx';

// Swipeable photos with room tags that jump to that room, and a counter.
export function Photos({ photos, height = 300, children, className = '' }) {
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const onScroll = () => {
    const el = track.current;
    if (el) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };
  const go = (i) => {
    const el = track.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  const rooms = [];
  photos.forEach((p, i) => p.label && !rooms.some((r) => r.label === p.label) && rooms.push({ label: p.label, i }));
  const current = photos[index]?.label;
  if (!photos.length) {
    return (
      <div className={`photos empty ${className}`} style={{ height }}>
        <Icon name="photo" size={30} />
        {children}
      </div>
    );
  }
  return (
    <div className={`photos ${className}`} style={{ height }}>
      <div className="photos-track" ref={track} onScroll={onScroll}>
        {photos.map((p, i) => (
          <img key={p.url + i} src={p.url} alt={p.label || `Photo ${i + 1}`} loading={i ? 'lazy' : 'eager'} />
        ))}
      </div>
      {children}
      <div className="photos-foot">
        {rooms.length > 1 && (
          <div className="photos-rooms">
            {rooms.map((r) => (
              <button type="button" key={r.label} className={current === r.label ? 'on' : ''} onClick={() => go(r.i)}>
                {r.label}
              </button>
            ))}
          </div>
        )}
        {photos.length > 1 && (
          <span className="photos-count">
            {index + 1} / {photos.length}
          </span>
        )}
      </div>
    </div>
  );
}

export function StatusBadge({ post }) {
  if (post.status === 'closed') return <span className="status-badge closed">{OUTCOME[post.extra.outcome] || 'Closed'}</span>;
  if (post.status === 'held') return <span className="status-badge held">{post.held?.mine ? 'You’re holding it' : 'On hold'}</span>;
  return null;
}

// The line that says why you can trust it.
function trustLine(post, owner) {
  if (owner?.agent) return { tone: 'warn', text: 'Agent · lists many homes' };
  const vouches = post.vouches?.count;
  if (vouches) return { tone: 'ok', text: `Vouched by ${vouches} · checked ${daysAgo(post.confirmed_at)}` };
  return { tone: '', text: `Owner checked ${daysAgo(post.confirmed_at)}` };
}

// A home in the spec-sheet list.
export function HomeRow({ post, selected = false }) {
  const x = post.extra;
  const trust = trustLine(post);
  return (
    <Link to={`/l/${post.id}`} className={`home-row${selected ? ' selected' : ''}${post.status === 'closed' ? ' gone' : ''}`}>
      <span className="home-row-photo">
        {post.photos[0] ? <img src={post.photos[0].url} alt="" loading="lazy" /> : <Icon name="house" size={24} />}
        <StatusBadge post={post} />
      </span>
      <span className="home-row-text">
        <span className="home-row-price">
          {rupees(post.price)}
          <small>/mo</small>
          {x.negotiable && <em>Open to offers</em>}
        </span>
        <span className="home-row-spec">{homeLine(x)}</span>
        <span className="home-row-where">
          {post.place} · {km(post.dist)}
          {x.suits && x.suits !== 'Anyone' ? ` · ${x.suits}` : ''}
        </span>
        <span className={`home-row-trust ${trust.tone}`}>{trust.text}</span>
      </span>
    </Link>
  );
}

// A thing as a row (the map's preview card).
export function ThingRow({ post }) {
  return (
    <Link to={`/l/${post.id}`} className="home-row">
      <span className="home-row-photo">
        {post.photos[0] ? <img src={post.photos[0].url} alt="" loading="lazy" /> : <Icon name="tag" size={24} />}
        <StatusBadge post={post} />
      </span>
      <span className="home-row-text">
        <span className="home-row-price">
          {priceLabel(post)}
          {post.extra.negotiable && <em>Open to offers</em>}
        </span>
        <span className="home-row-spec">{post.title}</span>
        <span className="home-row-where">
          {thingLine(post.extra)} · {km(post.dist)}
        </span>
        {post.held && <span className="home-row-trust warn">{holdText(post.held)}</span>}
      </span>
    </Link>
  );
}

// A thing in the photo grid.
export function ThingTile({ post }) {
  return (
    <Link to={`/l/${post.id}`} className={`thing-tile${post.status === 'closed' ? ' gone' : ''}`}>
      <span className="thing-photo">
        {post.photos[0] ? <img src={post.photos[0].url} alt="" loading="lazy" /> : <Icon name="tag" size={24} />}
        <StatusBadge post={post} />
      </span>
      <span className="thing-price">{priceLabel(post)}</span>
      <span className="thing-title">{post.title}</span>
      <span className="thing-meta">
        {post.extra.condition} · {km(post.dist)}
      </span>
    </Link>
  );
}

export function FreeTile({ post }) {
  return (
    <Link to={`/l/${post.id}`} className="free-tile">
      <span className="free-photo">
        {post.photos[0] ? <img src={post.photos[0].url} alt="" loading="lazy" /> : <Icon name="gift" size={22} />}
        <span className="status-badge free">Free</span>
      </span>
      <span className="free-title">{post.title}</span>
      <span className="free-meta">{km(post.dist)}</span>
    </Link>
  );
}

export function ShopRow({ shop }) {
  return (
    <Link to={`/s/${shop.id}`} className="shop-row">
      <span className="shop-row-cover">{shop.cover ? <img src={shop.cover} alt="" loading="lazy" /> : <Icon name="shop" size={22} />}</span>
      <span className="shop-row-text">
        <strong>{shop.name}</strong>
        <span className="shop-row-meta">
          {shop.category} · {km(shop.dist)}
        </span>
        <span className={`shop-row-open${shop.open.now ? ' now' : ''}`}>{shop.open.label}</span>
        <span className="shop-row-foot">
          {shop.recs > 0 && <span className="dim">Recommended by {shop.recs}</span>}
          {shop.offer && <span className="offer-chip">{shop.offer.label}</span>}
        </span>
      </span>
    </Link>
  );
}

// A home or a thing, as it shows in the feed: a cover, the price and the
// facts that matter, and a way into the full listing.
export function ListingSpec({ post }) {
  const x = post.extra;
  const home = post.type === 'rental';
  return (
    <Link to={`/l/${post.id}`} className={`spec listing${post.status === 'closed' ? ' gone' : ''}`}>
      {post.photos[0] && (
        <span className="spec-cover">
          <img src={post.photos[0].url} alt="" loading="lazy" />
          <StatusBadge post={post} />
          {post.photos.length > 1 && (
            <span className="spec-count">
              <Icon name="photo" size={13} /> {post.photos.length}
            </span>
          )}
        </span>
      )}
      <span className="spec-body">
        <span className="spec-head">
          <span className="spec-price">
            {priceLabel(post)}
            {home && <small>/month</small>}
          </span>
          <span className="spec-chip">{home ? x.bhk || x.kind : x.category}</span>
        </span>
        <span className="spec-title">{post.title}</span>
        <span className="spec-facts">
          {home
            ? [homeLine(x), x.available && `Available ${x.available.replace(/^From/, 'from')}`].filter(Boolean).join(' · ')
            : [x.condition, x.bought_year && `bought ${x.bought_year}`, x.negotiable && 'open to offers'].filter(Boolean).join(' · ')}
        </span>
        <span className="spec-foot">
          <span className="spec-zero">
            <Icon name="shield" size={14} /> {home ? 'No brokerage' : 'No fees, hold it free'}
          </span>
          <span className="spec-go">
            {home ? 'See the home' : 'See it'} <Icon name="chevronRight" size={15} />
          </span>
        </span>
      </span>
    </Link>
  );
}

// "Holding for 21 more hours"
export const holdText = (held) => `${held.mine ? 'You’re holding it' : 'On hold'} for ${hoursLeft(held.until)} more hours`;

export function FacesLine({ people, text }) {
  return (
    <span className="faces-line">
      <span className="faces">
        {people.slice(0, 3).map((p) => (
          <Avatar key={p.username} user={p} size={22} />
        ))}
      </span>
      <span>{text}</span>
    </span>
  );
}

// Keep a listing's page in sync with actions taken on it elsewhere.
export function useSynced(value) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return [v, setV];
}
