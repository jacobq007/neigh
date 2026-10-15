// Your passes: what's coming up, and what you've been to.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { eventParts } from '../lib/format.js';
import { dayName, timeRange } from '../lib/meet.js';
import EventCover from '../components/EventCover.jsx';
import { Icon } from '../components/icons.jsx';
import { Empty, Segmented, Spinner, TopBar } from '../components/ui.jsx';

export function passWhen(p) {
  if (p.pass.season) return `Season pass · ${p.nights} nights`;
  return `${p.night.of > 1 ? `Night ${p.night.number} · ` : ''}${dayName(p.starts_at)}, ${timeRange(p.starts_at)}`;
}

function PassRow({ p }) {
  const d = eventParts(p.starts_at);
  return (
    <Link to={`/passes/${p.code}`} className={`pass-row${p.upcoming ? '' : ' past'}`}>
      <span className="pass-row-date" aria-hidden="true">
        <small>{d.rel === 'Today' ? 'Today' : d.weekday}</small>
        <strong>{d.day}</strong>
        <small>{d.month}</small>
      </span>
      <span className="pass-row-main">
        <strong>{p.event.title}</strong>
        <span>{passWhen(p)}</span>
        <span className="dim">
          {p.pass.name}
          {p.admits > 1 && ` · admits ${p.admits}`}
          {p.names && ` · ${p.names}`}
        </span>
      </span>
      {p.scanned_at ? (
        <span className="ev-tag ok">In</span>
      ) : (
        <EventCover cover={p.event.cover} image={p.event.image} className="pass-row-cover" />
      )}
    </Link>
  );
}

export default function Passes() {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('upcoming');

  useEffect(() => {
    api('/meet/passes')
      .then(setList)
      .catch((err) => setError(err.message));
  }, []);

  const upcoming = list?.filter((p) => p.upcoming) || [];
  const past = (list?.filter((p) => !p.upcoming) || []).reverse();
  const shown = tab === 'upcoming' ? upcoming : past;

  return (
    <div className="page passes">
      <TopBar back title="Your passes" />
      <Segmented
        items={[
          { value: 'upcoming', label: `Coming up${upcoming.length ? ` · ${upcoming.length}` : ''}` },
          { value: 'past', label: 'Past' },
        ]}
        value={tab}
        onChange={setTab}
        className="meet-seg"
      />
      {error ? (
        <Empty icon="ticket" title="Couldn’t load your passes">
          {error}
        </Empty>
      ) : !list ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : shown.length === 0 ? (
        <Empty
          icon="ticket"
          title={tab === 'upcoming' ? 'No passes yet' : 'Nothing here yet'}
          action={
            tab === 'upcoming' && (
              <Link to="/meet" className="btn primary">
                See what’s on
              </Link>
            )
          }
        >
          {tab === 'upcoming' ? 'Passes you buy show up here, ready to scan at the gate.' : 'Events you’ve been to will show up here.'}
        </Empty>
      ) : (
        <div className="pass-list">
          {shown.map((p) => (
            <PassRow key={p.code} p={p} />
          ))}
        </div>
      )}
      {tab === 'upcoming' && upcoming.length > 0 && (
        <p className="pass-tip dim">
          <Icon name="photo" size={15} /> Tip: screenshot your pass in case there’s no signal at the gate.
        </p>
      )}
    </div>
  );
}
