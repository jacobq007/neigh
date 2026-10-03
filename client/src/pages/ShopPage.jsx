// A shop's page: open or not, what's on this week, the menu, and meets held
// there. Recommendations take the place of star ratings.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { haptic, km, plural, rupees, waLink } from '../lib/format.js';
import { directionsUrl } from '../lib/market.js';
import { Faces } from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { MeetupRow } from '../components/Meetup.jsx';
import OfferCard from '../components/Offer.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

const DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
export const time12 = (hhmm) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 && h < 24 ? 'PM' : 'AM'}`;
};
export const hoursLine = (hours) =>
  hours.open ? `${time12(hours.open)} – ${time12(hours.close)}${hours.closed?.length ? ` · closed ${hours.closed.map((d) => DAY_NAMES[d]).join(', ')}` : ''}` : 'Hours not set';

export default function ShopPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me, center, showToast } = useApp();
  const [shop, setShop] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    api(withCenter(`/shops/${id}`, center))
      .then(setShop)
      .catch((err) => setError(err.message));
  }, [id, center]);
  useEffect(load, [load]);

  if (error)
    return (
      <div className="page">
        <TopBar back title="Shop" />
        <Empty icon="shop" title="Not on neigh any more">
          {error}
        </Empty>
      </div>
    );
  if (!shop)
    return (
      <div className="page">
        <TopBar back title="" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const recommend = async () => {
    haptic();
    try {
      const r = await api(`/shops/${shop.id}/recommend`, { method: 'POST' });
      setShop((s) => ({ ...s, recommended: r.recommended, recs: r.recs }));
      if (r.recommended) showToast('Recommended. Neighbours will see it.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  const guard = (e) => {
    if (shop.sample) {
      e.preventDefault();
      showToast('Sample shop. On real shops this opens WhatsApp or calls them.');
    }
  };
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/market?k=shops'));
  // "including you and Riya": you first, if you're one of them.
  const firstNames = [...shop.recs_preview]
    .sort((a, b) => (b.username === me.username) - (a.username === me.username))
    .map((r) => (r.username === me.username ? 'you' : r.name.split(' ')[0]));

  return (
    <div className="page shop-page">
      <div className="shop-cover">
        {shop.cover ? <img src={shop.cover} alt="" /> : <Icon name="shop" size={40} />}
        <div className="photos-top">
          <button className="float-btn" onClick={goBack} aria-label="Back">
            <Icon name="back" size={20} />
          </button>
        </div>
      </div>

      <div className="shop-head">
        <h1>{shop.name}</h1>
        <span className="dim">
          {shop.category} · {shop.place} · {km(shop.dist)}
          {shop.since_year ? ` · since ${shop.since_year}` : ''}
        </span>
        <span className={`open-line${shop.open.now ? ' now' : ''}`}>
          <span className="open-dot" />
          {shop.open.label}
        </span>
        {shop.tagline && <p className="shop-tagline">{shop.tagline}</p>}
        {shop.recs > 0 && (
          <span className="recs-line">
            <Faces users={shop.recs_preview} size={22} />
            <span>
              Recommended by <strong>{plural(shop.recs, 'neighbour')}</strong>
              {firstNames.length ? `, including ${firstNames.slice(0, 2).join(' and ')}` : ''}
            </span>
          </span>
        )}
      </div>

      <div className="shop-actions">
        {shop.contact.whatsapp && shop.contact.phone && (
          <a className="shop-action" href={waLink(shop.contact.phone, `Hi! I found ${shop.name} on neigh.`)} target="_blank" rel="noreferrer" onClick={guard}>
            <Icon name="message" size={21} />
            WhatsApp
          </a>
        )}
        {shop.contact.call && shop.contact.phone && (
          <a className="shop-action" href={`tel:+91${shop.contact.phone}`} onClick={guard}>
            <Icon name="phone" size={21} />
            Call
          </a>
        )}
        <a className="shop-action" href={directionsUrl(shop.lat, shop.lng)} target="_blank" rel="noreferrer">
          <Icon name="directions" size={21} />
          Directions
        </a>
        {!shop.is_owner && (
          <button type="button" className={`shop-action${shop.recommended ? ' on' : ''}`} onClick={recommend} aria-pressed={shop.recommended}>
            <Icon name={shop.recommended ? 'check' : 'nod'} size={21} />
            Recommend
          </button>
        )}
      </div>

      {shop.is_owner && (
        <Link to="/shop" className="owner-cta mine">
          <span className="owner-cta-mark">
            <Icon name="chart" size={20} />
          </span>
          <span>
            <strong>This is your shop</strong>
            <span className="dim">Today’s counter code, offers and how the week went</span>
          </span>
          <Icon name="chevronRight" size={18} className="dim" />
        </Link>
      )}

      {shop.offers.length > 0 && (
        <section className="shop-section">
          <h2 className="listing-h">This week</h2>
          <div className="offer-list">
            {shop.offers.map((o) => (
              <OfferCard key={o.id} post={o} showShop={false} />
            ))}
          </div>
        </section>
      )}

      {shop.items.length > 0 && (
        <section className="shop-section">
          <h2 className="listing-h">{['Tailoring', 'Repairs', 'Salon', 'Fitness', 'Tuition', 'Services'].includes(shop.category) ? 'Prices' : 'Menu'}</h2>
          <div className="menu">
            {shop.items.map((it) => (
              <div key={it.id} className="menu-row">
                <span>{it.name}</span>
                <span className="menu-dots" />
                <strong>{it.price ? rupees(it.price) : ''}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="shop-section">
        <h2 className="listing-h">Good to know</h2>
        <div className="living">
          <div className="living-row">
            <Icon name="clock" size={19} />
            <span className="living-label">Hours</span>
            <span className="living-value">{hoursLine(shop.hours)}</span>
          </div>
          {shop.address && (
            <div className="living-row">
              <Icon name="pin" size={19} />
              <span className="living-label">Where</span>
              <span className="living-value">{shop.address}</span>
            </div>
          )}
          {shop.payments.length > 0 && (
            <div className="living-row">
              <Icon name="rupee" size={19} />
              <span className="living-label">Pay by</span>
              <span className="living-value">{shop.payments.join(', ')}</span>
            </div>
          )}
          {shop.delivery_km && (
            <div className="living-row">
              <Icon name="bike" size={19} />
              <span className="living-label">Delivers</span>
              <span className="living-value">Within {shop.delivery_km} km</span>
            </div>
          )}
          {shop.languages.length > 0 && (
            <div className="living-row">
              <Icon name="chime" size={19} />
              <span className="living-label">Speaks</span>
              <span className="living-value">{shop.languages.join(', ')}</span>
            </div>
          )}
        </div>
      </section>

      {shop.meets.length > 0 && (
        <section className="shop-section">
          <h2 className="listing-h">Meets held here</h2>
          <div className="mlist">
            {shop.meets.map((m) => (
              <MeetupRow key={m.id} post={m} showDate />
            ))}
          </div>
        </section>
      )}

      <p className="shop-foot">
        <Icon name="shield" size={15} /> No commission on anything you buy here. Deal with {shop.owner.name.split(' ')[0]} directly.
      </p>
    </div>
  );
}
