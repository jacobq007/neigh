// One pass, as it's shown at the gate: big QR code, the code under it, who
// it's for and when.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { fullStamp, rupees } from '../lib/format.js';
import { directionsUrl, methodLabel, passCalendar, timeOf, venueLine } from '../lib/meet.js';
import EventCover from '../components/EventCover.jsx';
import { Icon } from '../components/icons.jsx';
import QrCode from '../components/QrCode.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';
import { passWhen } from './Passes.jsx';

export default function PassPage() {
  const { code } = useParams();
  const [p, setP] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setP(null);
    api(`/meet/passes/${code}`)
      .then(setP)
      .catch((err) => setError(err.message));
  }, [code]);

  if (error)
    return (
      <div className="page">
        <TopBar back title="Pass" />
        <Empty icon="ticket" title="No such pass">
          {error}
        </Empty>
      </div>
    );
  if (!p)
    return (
      <div className="page">
        <TopBar back title="Pass" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const e = p.event;
  const state = p.status !== 'valid' ? 'refunded' : p.scanned_at ? 'in' : !p.upcoming ? 'over' : 'ready';

  return (
    <div className="page pass-page">
      <TopBar back title="Your pass" />
      <article className={`ticket${state === 'ready' ? '' : ` ${state}`}`}>
        <header className="ticket-top">
          <EventCover cover={e.cover} image={e.image} wide className="ticket-cover" />
          <span className="ticket-head">
            <small>{passWhen(p)}</small>
            <strong>{e.title}</strong>
            <span>{venueLine(e.venue, e.place)}</span>
          </span>
        </header>
        <div className="ticket-qr">
          {state === 'refunded' ? (
            <p className="ticket-void">This pass was refunded and won’t scan.</p>
          ) : (
            <QrCode text={p.code} size={220} />
          )}
          <strong className="ticket-code">{p.code}</strong>
          {state === 'in' && (
            <span className="ev-tag ok">
              <Icon name="check" size={13} strokeWidth={2.6} /> In at {timeOf(p.scanned_at)}
            </span>
          )}
          {state === 'over' && <span className="ev-tag muted">This night is over</span>}
        </div>
        <div className="ticket-tear" aria-hidden="true" />
        <dl className="ticket-facts">
          <div>
            <dt>Pass</dt>
            <dd>{p.pass.name}</dd>
          </div>
          <div>
            <dt>Admits</dt>
            <dd>{p.admits === 1 ? '1 person' : `${p.admits} people`}</dd>
          </div>
          {p.names && (
            <div className="wide">
              <dt>Names</dt>
              <dd>{p.names}</dd>
            </div>
          )}
          <div>
            <dt>Paid</dt>
            <dd>{p.order.total ? `${rupees(p.order.total)} · ${methodLabel(p.order.method)}` : 'Free'}</dd>
          </div>
          <div>
            <dt>Bought</dt>
            <dd>{fullStamp(p.order.bought_at)}</dd>
          </div>
        </dl>
      </article>

      <div className="pass-actions">
        <a href={directionsUrl(e.venue, e.place)} target="_blank" rel="noreferrer">
          <Icon name="directions" size={20} /> Directions
        </a>
        <button type="button" onClick={() => passCalendar(p)}>
          <Icon name="calendar" size={20} /> Calendar
        </button>
        <Link to={`/e/${e.id}`}>
          <Icon name="ticket" size={20} /> Event
        </Link>
      </div>

      {e.rules.length > 0 && (
        <section className="pass-rules">
          <h3 className="section-title">Good to know</h3>
          <ul className="ev-rules">
            {e.rules.map((rule) => (
              <li key={rule}>
                <Icon name="check" size={16} /> {rule}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="pass-tip dim">
        <Icon name="photo" size={15} /> Screenshot this in case there’s no signal at the gate. Sold by {e.host}.
      </p>
    </div>
  );
}
