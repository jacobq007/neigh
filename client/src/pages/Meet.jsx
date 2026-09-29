import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { eventParts, km, plural } from '../lib/format.js';
import { Icon } from '../components/icons.jsx';
import { MeetupRow } from '../components/Meetup.jsx';
import { Empty, Segmented, Spinner, Tabs, TopBar } from '../components/ui.jsx';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'meet', label: 'Casual meets' },
  { value: 'event', label: 'Events' },
  { value: 'newcomers', label: 'First-timer friendly' },
  { value: 'mine', label: 'Yours' },
];

// How a casual meet works, borrowed from the munch: public, low-pressure,
// newcomer-first, easy to find.
function HowItWorks() {
  const [open, setOpen] = useState(false);
  return (
    <section className={`how${open ? ' open' : ''}`}>
      <button className="how-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name="cup" size={20} />
        <span>
          <strong>How casual meets work</strong>
          <small>Small get-togethers, no pressure</small>
        </span>
        <Icon name="chevronDown" size={18} className="how-chev" />
      </button>
      {open && (
        <ul>
          <li>
            <Icon name="pin" size={17} /> Always somewhere public: a café, a park gate, a society ground.
          </li>
          <li>
            <Icon name="rupee" size={17} /> Everyone pays their own way. Nobody is selling anything.
          </li>
          <li>
            <Icon name="sprout" size={17} /> First-timers are expected. Hosts watch out for them and introduce them around.
          </li>
          <li>
            <Icon name="flag" size={17} /> Every meet says how to find the group, so walking in alone is easy.
          </li>
          <li>
            <Icon name="repeat" size={17} /> Most repeat, like every Friday or every 2nd Sunday, so you can come when it suits you.
          </li>
          <li>
            <Icon name="here" size={17} /> Tap “I’m here” when you arrive. Showing up is what builds your standing.
          </li>
        </ul>
      )}
    </section>
  );
}

export function GroupRow({ g, onJoin }) {
  return (
    <div className="grow">
      <Link to={`/g/${g.id}`} className="group-mark">
        <Icon name={g.icon} size={24} strokeWidth={1.7} />
      </Link>
      <Link to={`/g/${g.id}`} className="grow-info">
        <strong>{g.name}</strong>
        <span>{[g.category, g.place, g.dist != null && km(g.dist)].filter(Boolean).join(' · ')}</span>
        <span className="dim">
          {plural(g.member_count, 'member')}
          {g.upcoming > 0 && ` · ${plural(g.upcoming, 'meetup')} coming up`}
        </span>
      </Link>
      {onJoin &&
        (g.is_member ? (
          <span className="joined">
            <Icon name="check" size={14} strokeWidth={2.4} /> In
          </span>
        ) : (
          <button className="btn soft sm" onClick={() => onJoin(g)}>
            Join
          </button>
        ))}
    </div>
  );
}

function Meetups() {
  const { center } = useApp();
  const [filter, setFilter] = useState('all');
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setList(null);
    setError(null);
    const ctl = new AbortController();
    api(withCenter(`/meetups?filter=${filter}`, center), { signal: ctl.signal })
      .then(setList)
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    return () => ctl.abort();
  }, [filter, center, attempt]);

  const days = [];
  for (const p of list || []) {
    const e = eventParts(p.starts_at);
    let day = days.find((d) => d.key === e.key);
    if (!day) days.push((day = { key: e.key, label: e.rel || `${e.weekdayLong}, ${e.day} ${e.month}`, items: [] }));
    day.items.push(p);
  }

  return (
    <>
      <HowItWorks />
      <Tabs items={FILTERS} value={filter} onChange={setFilter} />
      {error ? (
        <Empty icon="cup" title="Couldn’t load meetups" action={<button className="btn soft" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}>
          {error}
        </Empty>
      ) : !list ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <Empty
          icon="cup"
          title={filter === 'mine' ? 'Nothing planned yet' : 'Nothing coming up'}
          action={
            <Link to="/new?kind=event" className="btn primary">
              Host a casual meet
            </Link>
          }
        >
          {filter === 'mine' ? 'Say you’re going to something, or host your own.' : 'Be the one who gets people together.'}
        </Empty>
      ) : (
        days.map((d) => (
          <section key={d.key} className="day">
            <h3 className="day-head">{d.label}</h3>
            {d.items.map((p) => (
              <MeetupRow key={p.id} post={p} />
            ))}
          </section>
        ))
      )}
      <Link to="/new?kind=event" className="host-cta">
        <Icon name="flag" size={22} />
        <span>
          <strong>Host a casual meet</strong>
          <small>Pick a public spot, a time, and how people will find you. That’s it.</small>
        </span>
        <Icon name="chevronRight" size={18} />
      </Link>
    </>
  );
}

function Groups() {
  const { center, showToast } = useApp();
  const [scope, setScope] = useState('nearby');
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    api(withCenter(`/groups?scope=${scope}`, center))
      .then(setData)
      .catch((err) => showToast(err.message, 'error'));
  }, [scope, center, showToast]);

  const join = async (g) => {
    try {
      const updated = await api(`/groups/${g.id}/join`, { method: 'POST' });
      setData((d) => ({ ...d, groups: d.groups.map((x) => (x.id === g.id ? { ...x, ...updated } : x)) }));
      showToast(`You’re in ${g.name}.`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <>
      <Tabs
        items={[
          { value: 'nearby', label: 'Near you' },
          { value: 'mine', label: 'Yours' },
        ]}
        value={scope}
        onChange={setScope}
      />
      {!data ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : data.groups.length === 0 ? (
        <Empty icon="users" title="No groups yet" action={<Link to="/groups/new" className="btn primary">Start a group</Link>}>
          Join one nearby, or start one for the people you want to meet.
        </Empty>
      ) : (
        <div className="group-list">
          {data.groups.map((g) => (
            <GroupRow key={g.id} g={g} onJoin={join} />
          ))}
        </div>
      )}
      <Link to="/groups/new" className="host-cta">
        <Icon name="users" size={22} />
        <span>
          <strong>Start a group</strong>
          <small>Runners, readers, musicians, new parents. Find your people and plan meets.</small>
        </span>
        <Icon name="chevronRight" size={18} />
      </Link>
    </>
  );
}

export default function Meet() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'groups' ? 'groups' : 'meetups';
  return (
    <div className="page meet">
      <TopBar
        title="Meet"
        right={
          <Link to={tab === 'groups' ? '/groups/new' : '/new?kind=event'} className="icon-btn" aria-label={tab === 'groups' ? 'Start a group' : 'Host a meetup'}>
            <Icon name="plus" size={24} />
          </Link>
        }
      />
      <Segmented
        items={[
          { value: 'meetups', label: 'Meetups', icon: 'cup' },
          { value: 'groups', label: 'Groups', icon: 'users' },
        ]}
        value={tab}
        onChange={(v) => setParams(v === 'groups' ? { tab: 'groups' } : {}, { replace: true })}
        className="meet-seg"
      />
      {tab === 'meetups' ? <Meetups /> : <Groups />}
    </div>
  );
}
