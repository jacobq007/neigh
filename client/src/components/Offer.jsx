import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { eventParts, haptic, plural, rupees } from '../lib/format.js';
import { Icon } from './icons.jsx';
import { Sheet, Spinner } from './ui.jsx';

const TZ = 'Asia/Kolkata';
const dayKey = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });

// "today only", "till Sunday", "till 12 Oct"
export function validLabel(iso) {
  if (!iso) return null;
  const end = new Date(iso);
  const days = Math.round((new Date(dayKey(end)) - new Date(dayKey(new Date()))) / 864e5);
  if (days <= 0) return 'today only';
  if (days === 1) return 'till tomorrow';
  if (days < 7) return `till ${end.toLocaleDateString('en-IN', { weekday: 'long', timeZone: TZ })}`;
  return `till ${end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: TZ })}`;
}

const timeLabel = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'PM' : 'AM'}`;
};

export function offerTerms(x) {
  if (x.kind === 'drop') {
    const p = eventParts(x.ready_at);
    return `Ready ${p.rel ? p.rel.toLowerCase() : `${p.weekday} ${p.day} ${p.month}`}, ${p.time}`;
  }
  return [x.after && `after ${timeLabel(x.after)}`, validLabel(x.valid_to), x.redeem === 'mention' ? 'mention neigh' : 'show the code'].filter(Boolean).join(' · ');
}

// An offer or a drop from a shop, with the one action that matters.
export default function OfferCard({ post: initial, showShop = true, onChange }) {
  const { center, showToast } = useApp();
  const [post, setPost] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [qty, setQty] = useState(initial.my_claim?.qty || 1);
  const x = post.extra;
  const drop = x.kind === 'drop';
  const left = drop ? Math.max(0, x.qty - (post.claims?.qty || 0)) : null;
  const full = drop ? left <= 0 && !post.my_claim : x.limit && post.claims?.count >= x.limit && !post.my_claim;

  const update = (next) => {
    setPost(next);
    onChange?.(next);
  };

  const claim = async (n = qty) => {
    setBusy(true);
    haptic(12);
    try {
      const fresh = await api(withCenter(`/offers/${post.id}/claim`, center), { method: 'POST', body: { qty: n } });
      update(fresh);
      setSheet(true);
    } catch (err) {
      if (err.code === 'key_needed') showToast('Claiming offers needs a key from a neighbour.', 'error');
      else showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const unclaim = async () => {
    setBusy(true);
    try {
      update(await api(withCenter(`/offers/${post.id}/claim`, center), { method: 'DELETE' }));
      setSheet(false);
      showToast(drop ? 'Let go. Someone else can have it.' : 'Removed.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const claimed = post.my_claim;
  return (
    <div className={`offer-card${drop ? ' drop' : ''}`}>
      <div className="offer-top">
        <span className="offer-label">{drop ? 'Drop' : x.label}</span>
        <span className="offer-terms">{offerTerms(x)}</span>
      </div>
      <strong className="offer-title">{post.title}</strong>
      {drop && (
        <span className="offer-detail">
          {plural(x.qty, 'piece')}
          {post.price ? ` · ${rupees(post.price)} each` : ''} · pay at the counter
        </span>
      )}
      <div className="offer-foot">
        <span className="offer-stat">
          {drop
            ? left > 0
              ? `${left} left of ${x.qty}`
              : 'All held'
            : post.claims?.count
              ? `${post.claims.count} claimed${x.limit ? ` of ${x.limit}` : ''}`
              : 'Be the first'}
        </span>
        {showShop && post.shop && (
          <Link to={`/s/${post.shop.id}`} className="offer-shop">
            <Icon name="shop" size={14} /> {post.shop.name}
          </Link>
        )}
        {post.mine ? (
          <span className="offer-mine">Your {drop ? 'drop' : 'offer'}</span>
        ) : claimed ? (
          <button type="button" className="btn sm soft" onClick={() => setSheet(true)}>
            <Icon name="check" size={16} /> {drop ? `Holding ${claimed.qty}` : 'Your code'}
          </button>
        ) : (
          <span className="offer-act">
            {drop && left > 1 && (
              <span className="qty">
                <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="One less" disabled={qty <= 1}>
                  <Icon name="minus" size={14} />
                </button>
                <span>{qty}</span>
                <button type="button" onClick={() => setQty((q) => Math.min(5, left, q + 1))} aria-label="One more" disabled={qty >= Math.min(5, left)}>
                  <Icon name="plus" size={14} />
                </button>
              </span>
            )}
            <button type="button" className="btn sm primary" onClick={() => claim()} disabled={busy || full}>
              {busy ? <Spinner small /> : full ? 'All gone' : drop ? `Hold ${qty}` : 'Claim'}
            </button>
          </span>
        )}
      </div>

      <Sheet open={sheet && !!claimed} onClose={() => setSheet(false)}>
        {claimed && (
          <div className="code-sheet">
            <span className="code-sheet-shop">{post.shop?.name}</span>
            <h3>{post.title}</h3>
            <div className={`claim-code${claimed.redeemed ? ' used' : ''}`}>{claimed.code}</div>
            <p>
              {claimed.redeemed
                ? 'Used at the counter. Enjoy!'
                : drop
                  ? `${plural(claimed.qty, 'piece')} held for you. Show this at the counter and pay there.`
                  : x.redeem === 'mention'
                    ? 'Tell them you saw it on neigh, or show this code.'
                    : 'Show this code at the counter.'}
            </p>
            <span className="code-sheet-terms">{offerTerms(x)}</span>
            {!claimed.redeemed && (
              <button type="button" className="btn ghost block" onClick={unclaim} disabled={busy}>
                {drop ? 'I can’t make it, let it go' : 'Remove it'}
              </button>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
