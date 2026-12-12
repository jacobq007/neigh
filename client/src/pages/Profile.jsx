import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { km, monthYear, plural, timeAgo, waLink } from '../lib/format.js';
import { W } from '../lib/words.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { MeetupRow } from '../components/Meetup.jsx';
import NeighCard, { NeighQuote } from '../components/NeighCard.jsx';
import { Empty, Segmented, Sheet, Spinner, TopBar } from '../components/ui.jsx';
import { GroupRow } from './Meet.jsx';

function StandingSheet({ standing, open, onClose, isMe }) {
  return (
    <Sheet open={open} onClose={onClose} title="Standing" tall>
      <div className="standing-sheet">
        <p className="dim">
          Standing grows with what you give the neighbourhood: useful news, hosting, and above all showing up.
          {isMe ? ' Here’s where yours comes from.' : ''}
        </p>
        <table className="earn">
          <tbody>
            {standing.earn.map((e) => (
              <tr key={e.key} className={e.count ? '' : 'zero'}>
                <td>{e.label}</td>
                <td className="num">{e.count}</td>
                <td className="num dim">×{e.pts}</td>
                <td className="num strong">{e.total}</td>
              </tr>
            ))}
            <tr className="total">
              <td>Total</td>
              <td />
              <td />
              <td className="num">{standing.points}</td>
            </tr>
          </tbody>
        </table>
        <h4>Levels</h4>
        <ol className="ladder">
          {standing.levels.map((l) => (
            <li key={l.level} className={l.level === standing.level ? 'here' : l.level < standing.level ? 'past' : ''}>
              <span className="ladder-n">{l.level}</span>
              <span className="ladder-name">{l.name}</span>
              <span className="ladder-at">{l.at.toLocaleString('en-IN')}</span>
            </li>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}

const LATELY = {
  posted: { icon: 'wave', text: () => 'Neighed' },
  passed: { icon: 'pass', text: (i) => <>Passed on {i.post.author.name.split(' ')[0]}’s neigh</> },
  went: { icon: 'here', text: (i) => <>Showed up to <Link to={`/n/${i.target.id}`}>{i.target.title}</Link></> },
  joined: { icon: 'users', text: (i) => <>Joined <Link to={`/g/${i.group.id}`}>{i.group.name}</Link></> },
  started: { icon: 'flag', text: (i) => <>Started <Link to={`/g/${i.group.id}`}>{i.group.name}</Link></> },
};

function Lately({ items }) {
  if (!items.length) return <Empty icon="around" title="Nothing yet">Their neighbourhood life will show up here.</Empty>;
  return (
    <ol className="lately">
      {items.map((i, n) => {
        const kind = LATELY[i.kind];
        return (
          <li key={`${i.kind}-${i.at}-${n}`}>
            <span className="lately-mark">
              <Icon name={kind.icon} size={15} strokeWidth={2} />
            </span>
            <div className="lately-body">
              <p>
                {kind.text(i)} <span className="dim">· {timeAgo(i.at)}</span>
              </p>
              {i.post && <NeighQuote post={i.post} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function Profile() {
  const { username } = useParams();
  const { me, center, showToast } = useApp();
  const [u, setU] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('lately');
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    setU(null);
    setError(null);
    setTab('lately');
    api(withCenter(`/users/${username}`, center))
      .then(setU)
      .catch((err) => setError(err.message));
  }, [username, center, me.avatar, me.name, me.bio, me.now_text]);

  if (error)
    return (
      <div className="page">
        <TopBar back title={`@${username}`} />
        <Empty icon="users" title="Neighbour not found">
          {error}
        </Empty>
      </div>
    );
  if (!u)
    return (
      <div className="page">
        <TopBar back={username !== me.username} title="" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const s = u.standing;
  const guard = (e) => {
    if (u.is_sample) {
      e.preventDefault();
      showToast('Sample business. On real pages this opens WhatsApp or calls them directly.');
    }
  };
  const toNext = s.next ? s.next.at - s.points : 0;

  return (
    <div className="page profile">
      <TopBar
        back={!u.is_me}
        title={u.is_me ? '' : `@${u.username}`}
        right={
          u.is_me && (
            <Link to="/settings" className="icon-btn" aria-label="Settings">
              <Icon name="sliders" size={22} />
            </Link>
          )
        }
      />

      <section className="card-id">
        <div className="id-top">
          <div className="id-name">
            <h1>{u.is_business && u.business_name ? u.business_name : u.name}</h1>
            <span className="id-handle">
              @{u.username}
              {u.is_business && ` · ${u.business_category || 'Local business'}, run by ${u.name}`}
            </span>
          </div>
          <Avatar user={u} size={64} />
        </div>

        {u.now_text && (
          <div className="id-now">
            <span className="now-pulse" />
            <span className="now-label">Now</span>
            <span className="now-text">{u.now_text}</span>
            <span className="dim">{timeAgo(u.now_at)}</span>
          </div>
        )}
        {u.is_me && !u.now_text && (
          <Link to="/settings" className="id-now empty">
            <span className="now-label">Now</span>
            <span className="now-text dim">What are you up to? Tell the neighbourhood.</span>
          </Link>
        )}
        {u.bio && <p className="id-bio">{u.bio}</p>}

        <div className="id-meta">
          <span>
            <Icon name="pin" size={14} strokeWidth={2} /> {u.settling ? `New in ${u.place}` : u.place}
          </span>
          <span>
            <Icon name="calendar" size={14} strokeWidth={2} /> Neighbour since {monthYear(u.created_at)}
          </span>
          {u.invited_by && (
            <span>
              <Icon name="key" size={14} strokeWidth={2} /> Key from <Link to={`/u/${u.invited_by.username}`}>{u.invited_by.name}</Link>
            </span>
          )}
        </div>

        {!u.is_me && me.access !== 'lister' && u.access !== 'lister' && <div className="id-actions"><Link className="btn soft" to={'/messages/'+u.username}><Icon name="chime" size={17}/>Chat</Link></div>}
        {u.is_me ? (
          <div className="id-actions">
            <Link to="/settings" className="btn soft">
              Edit
            </Link>
            <Link to="/keys" className="btn soft">
              <Icon name="key" size={17} /> Hand out {W.keys}
            </Link>
          </div>
        ) : (
          u.contact && (
            <div className="id-actions">
              <a className="btn wa" href={waLink(u.contact, `Hi ${u.business_name || u.name}! Found you on neigh.`)} target="_blank" rel="noreferrer" onClick={guard}>
                <Icon name="message" size={17} /> WhatsApp
              </a>
              <a className="btn soft" href={`tel:+91${u.contact}`} onClick={guard}>
                <Icon name="phone" size={17} /> Call
              </a>
            </div>
          )
        )}
      </section>

      <button className="standing" onClick={() => setSheet(true)}>
        <div className="standing-top">
          <span className="lvl">
            <small>Level</small>
            {s.level}
          </span>
          <span className="standing-name">
            <strong>{s.name}</strong>
            <span>{s.points.toLocaleString('en-IN')} points</span>
          </span>
          <Icon name="chevronRight" size={18} className="dim" />
        </div>
        <div className="bar">
          <span style={{ '--p': s.progress }} />
        </div>
        <div className="standing-next">{s.next ? `${toNext} to ${s.next.name}` : 'Top level. Legendary.'}</div>
        <div className="impact">
          <div>
            <strong>{s.impact.seen}</strong>
            <span>neighbours reached</span>
          </div>
          <div>
            <strong>{s.impact.travelled ? km(s.impact.travelled) : '0 km'}</strong>
            <span>word travelled</span>
          </div>
          <div>
            <strong>{s.impact.went}</strong>
            <span>meets shown up to</span>
          </div>
        </div>
      </button>

      {s.badges.length > 0 && (
        <div className="badges">
          {s.badges.map((b) => (
            <span className="badge-chip" key={b.key} title={b.desc}>
              <Icon name={b.icon} size={16} strokeWidth={2} />
              {b.name}
            </span>
          ))}
        </div>
      )}

      {u.plans.length > 0 && (
        <section className="plans">
          <h3 className="section-title pad">Up to</h3>
          {u.plans.map((p) => (
            <MeetupRow key={p.id} post={p} showDate />
          ))}
        </section>
      )}

      <Segmented
        items={[
          { value: 'lately', label: 'Lately' },
          { value: 'neighs', label: `${u.neighs.length} ${u.neighs.length === 1 ? W.post : W.posts}` },
          { value: 'groups', label: plural(u.groups.length, 'group') },
        ]}
        value={tab}
        onChange={setTab}
        className="profile-seg"
      />

      {tab === 'lately' && <Lately items={u.lately} />}
      {tab === 'neighs' &&
        (u.neighs.length ? (
          u.neighs.map((p) => <NeighCard key={p.id} post={p} onDeleted={(id) => setU((x) => ({ ...x, neighs: x.neighs.filter((n) => n.id !== id) }))} />)
        ) : (
          <Empty icon="wave" title="No neighs yet" action={u.is_me && <Link to="/new" className="btn primary">{W.compose} something</Link>}>
            {u.is_me ? `Let ${u.place} know what’s happening.` : null}
          </Empty>
        ))}
      {tab === 'groups' &&
        (u.groups.length ? (
          <div className="group-list">
            {u.groups.map((g) => (
              <GroupRow key={g.id} g={g} />
            ))}
          </div>
        ) : (
          <Empty icon="users" title="No groups yet" />
        ))}

      <StandingSheet standing={s} open={sheet} onClose={() => setSheet(false)} isMe={u.is_me} />
    </div>
  );
}
