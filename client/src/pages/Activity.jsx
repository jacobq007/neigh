import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { GROUPS } from '../lib/features.js';
import { timeAgo } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

const KIND = {
  nod: 'nod',
  like: 'nod',
  chime: 'chime',
  comment: 'chime',
  pass: 'pass',
  rsvp: 'cup',
  joined: 'key',
  group_join: 'users',
  meetup: 'flag',
  visit: 'door',
  visit_ok: 'door',
  visit_no: 'door',
  hold: 'hand',
  vouch: 'shield',
  listing: 'clock',
  alert: 'bell',
  recommend: 'shop',
  review: 'shield',
  moderation: 'shield',
  arrive: 'pass',
};

const LISTING_KINDS = ['visit', 'visit_ok', 'visit_no', 'hold', 'vouch', 'listing', 'alert'];

function target(n) {
  if (n.post && (LISTING_KINDS.includes(n.kind) || n.post.type === 'rental' || n.post.type === 'item')) return `/l/${n.post.id}`;
  if (n.kind === 'recommend') return '/shop';
  if (n.kind === 'review') return '/review';
  if (n.post) return `/n/${n.post.id}`;
  if (GROUPS && n.group) return `/g/${n.group.id}`;
  if (n.actor) return `/u/${n.actor.username}`;
  return '/';
}

export default function Activity() {
  const { refreshMe, showToast } = useApp();
  const [items, setItems] = useState(null);

  useEffect(() => {
    api('/notifications')
      .then((list) => {
        setItems(GROUPS ? list : list.filter((n) => n.kind !== 'group_join'));
        // Seen now; the highlight stays until the next visit.
        if (list.some((n) => !n.read)) {
          api('/notifications/read', { method: 'POST' })
            .then(() => refreshMe())
            .catch(() => {});
        }
      })
      .catch((err) => showToast(err.message, 'error'));
  }, [refreshMe, showToast]);

  if (!items)
    return (
      <div className="page">
        <TopBar back title="Activity" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const fresh = items.filter((n) => !n.read);
  const earlier = items.filter((n) => n.read);
  const row = (n) => (
    <Link to={target(n)} className={`act-row${n.read ? '' : ' unread'}`} key={n.id}>
      <span className="act-face">
        {n.actor ? <Avatar user={n.actor} size={42} /> : <span className="act-blank" />}
        <span className={`act-kind k-${KIND[n.kind] || 'bell'}`}>
          <Icon name={KIND[n.kind] || 'bell'} size={12} strokeWidth={2.2} />
        </span>
      </span>
      <span className="act-text">
        <span>
          {n.actor && <strong>{n.actor.name} </strong>}
          {n.body}
        </span>
        {n.post && (n.post.title || n.post.text) && <span className="act-snip">{n.post.title || n.post.text}</span>}
      </span>
      <span className="dim act-time">{timeAgo(n.created_at)}</span>
    </Link>
  );

  return (
    <div className="page">
      <TopBar back title="Activity" />
      {items.length === 0 ? (
        <Empty icon="bell" title="All quiet">
          Nods, chimes, passes, RSVPs and neighbours who join with your key will show up here.
        </Empty>
      ) : (
        <>
          {fresh.length > 0 && (
            <>
              <h3 className="section-title pad">New</h3>
              {fresh.map(row)}
            </>
          )}
          {earlier.length > 0 && (
            <>
              <h3 className="section-title pad">Earlier</h3>
              {earlier.map(row)}
            </>
          )}
        </>
      )}
    </div>
  );
}
