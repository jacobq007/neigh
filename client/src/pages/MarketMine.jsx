// Everything of yours in the Market: what you've listed (and who asked to
// visit), what you're holding, and visits you've asked for.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { plural, timeAgo } from '../lib/format.js';
import { OUTCOME, daysLeft, hoursLeft, priceLabel } from '../lib/market.js';
import { Icon } from '../components/icons.jsx';
import { StatusBadge } from '../components/Market.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

function MineRow({ post }) {
  const pending = post.requests.filter((r) => r.status === 'pending').length;
  const left = daysLeft(post.expires_at);
  const closed = post.status === 'closed';
  return (
    <Link to={`/l/${post.id}`} className={`mine-row${closed ? ' gone' : ''}`}>
      <span className="mine-photo">
        {post.photos[0] ? <img src={post.photos[0].url} alt="" /> : <Icon name="tag" size={22} />}
        <StatusBadge post={post} />
      </span>
      <span className="mine-text">
        <strong>{post.title}</strong>
        <span className="dim">
          {priceLabel(post)}
          {post.type === 'rental' ? '/mo' : ''} · {post.place}
        </span>
        <span className={`mine-state${!closed && left <= 3 ? ' due' : ''}`}>
          {closed
            ? OUTCOME[post.extra.outcome] || 'Closed'
            : post.held_by
              ? `${post.held_by.name} is holding it`
              : left <= 3
                ? `Comes down in ${plural(left, 'day')}. Still available?`
                : `Up for ${left} more days`}
        </span>
      </span>
      {pending > 0 && <span className="mine-count">{pending}</span>}
      <Icon name="chevronRight" size={18} className="dim" />
    </Link>
  );
}

export default function MarketMine() {
  const { me, showToast } = useApp();
  const [data, setData] = useState(null);
  useEffect(() => {
    api('/market/mine')
      .then(setData)
      .catch((err) => showToast(err.message, 'error'));
  }, [showToast]);

  return (
    <div className="page">
      <TopBar back title="Your Market" />
      {!data ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : (
        <div className="mine">
          <div className="mine-new">
            <Link to="/market/list-home" className="mine-new-btn">
              <Icon name="house" size={20} /> List a home
            </Link>
            {me.access !== 'lister' && (
              <Link to="/market/sell" className="mine-new-btn">
                <Icon name="tag" size={20} /> Sell something
              </Link>
            )}
          </div>

          <h2 className="market-h">Your listings</h2>
          {data.listings.length ? (
            data.listings.map((p) => <MineRow key={p.id} post={p} />)
          ) : (
            <Empty icon="tag" title="Nothing listed yet">
              A spare room, a cycle you’ve outgrown, a stack of boxes. Neighbours nearby will see it first.
            </Empty>
          )}

          {data.holding.length > 0 && (
            <>
              <h2 className="market-h">You’re holding</h2>
              {data.holding.map((p) => (
                <Link key={p.id} to={`/l/${p.id}`} className="mine-row">
                  <span className="mine-photo">{p.photos[0] && <img src={p.photos[0].url} alt="" />}</span>
                  <span className="mine-text">
                    <strong>{p.title}</strong>
                    <span className="dim">
                      {priceLabel(p)} · {p.author.name}
                    </span>
                    <span className="mine-state">{plural(hoursLeft(p.held.until), 'hour')} left to pick it up</span>
                  </span>
                  <Icon name="chevronRight" size={18} className="dim" />
                </Link>
              ))}
            </>
          )}

          {data.visits.length > 0 && (
            <>
              <h2 className="market-h">Visits you asked for</h2>
              {data.visits.map((v) => (
                <Link key={v.id} to={`/l/${v.post_id}`} className="visit-line">
                  <Icon name="door" size={20} />
                  <span>
                    <strong>{v.title}</strong>
                    <span className="dim">
                      {v.slot} · asked {timeAgo(v.created_at)}
                    </span>
                  </span>
                  <span className={`visit-status ${v.status}`}>{v.status === 'accepted' ? 'Yes' : v.status === 'declined' ? 'No' : 'Waiting'}</span>
                </Link>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
