// An event as a row in Meet: cover, who's running it, when and where, the
// price, and the one line that helps you decide.
import { Link } from 'react-router-dom';
import { km, plural, rupees } from '../lib/format.js';
import { dayName, priceLabel, timeRange } from '../lib/meet.js';
import EventCover from './EventCover.jsx';
import { Icon } from './icons.jsx';

export const eventLink = (e) => (e.ticketed ? `/e/${e.id}` : `/n/${e.id}`);

export function EventRow({ e, showDay = false }) {
  const where = [e.venue || e.place, e.dist != null && km(e.dist)].filter(Boolean).join(' · ');
  return (
    <Link to={eventLink(e)} className="ev-row">
      <EventCover cover={e.cover} image={e.image} className="ev-row-cover" />
      <span className="ev-row-main">
        <span className="ev-row-host">
          {e.host.name}
          {e.host.is_business && <Icon name="shop" size={12} strokeWidth={2.2} />}
        </span>
        <strong className="ev-row-title">{e.title}</strong>
        <span className="ev-row-line">
          {e.live ? <span className="ev-live">On now</span> : showDay && `${dayName(e.starts_at)} · `}
          {timeRange(e.starts_at, e.ends_at)}
          {e.night && ` · Night ${e.night.number} of ${e.night.of}`}
        </span>
        <span className="ev-row-line">{where}</span>
        <span className="ev-row-foot">
          <strong>{priceLabel(e.price)}</strong>
          {e.mine ? (
            <span className="ev-tag ink">Hosting</span>
          ) : e.my_passes > 0 ? (
            <span className="ev-tag ok">
              <Icon name="check" size={12} strokeWidth={2.6} /> {plural(e.my_passes, 'pass', 'passes')}
            </span>
          ) : e.selling ? (
            <span className={`ev-tag ${e.selling.tone}`}>{e.selling.label}</span>
          ) : !e.ticketed && e.going_count > 0 ? (
            <span className="ev-tag muted">{e.going_count} going</span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}

// One of your own events, on the Hosting side.
export function HostRow({ e }) {
  const t = e.tonight;
  const pct = t && t.capacity ? Math.min(100, Math.round((t.sold / t.capacity) * 100)) : null;
  return (
    <Link to={e.ticketed ? `/e/${e.id}/host` : `/n/${e.id}`} className="host-row">
      <EventCover cover={e.cover} image={e.image} className="host-row-cover" />
      <span className="host-row-main">
        <strong>{e.title}</strong>
        <span className="dim">
          {e.over ? 'Finished' : `${t?.live ? 'On now' : dayName(e.starts_at)} · ${timeRange(e.starts_at, e.ends_at)}`}
          {t && e.night && ` · Night ${t.number}`}
        </span>
        {e.ticketed ? (
          <>
            {pct != null && !e.over && (
              <span className="host-row-bar" aria-label={`${t.sold} of ${t.capacity} places sold`}>
                <span style={{ width: `${pct}%` }} />
              </span>
            )}
            <span className="host-row-nums">
              {t && !e.over && (
                <span>
                  <strong>{t.sold.toLocaleString('en-IN')}</strong>
                  {t.capacity ? ` of ${t.capacity.toLocaleString('en-IN')}` : ''} {e.night ? 'this night' : 'coming'}
                </span>
              )}
              <span>
                <strong>{rupees(e.sales)}</strong> sales
              </span>
            </span>
          </>
        ) : (
          <span className="host-row-nums">
            <span>
              <strong>{e.going_count}</strong> going · RSVP meetup
            </span>
          </span>
        )}
      </span>
      <Icon name="chevronRight" size={18} className="dim" />
    </Link>
  );
}
