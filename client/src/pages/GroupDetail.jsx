import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { km, plural } from '../lib/format.js';
import { W } from '../lib/words.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { MeetupRow } from '../components/Meetup.jsx';
import NeighCard from '../components/NeighCard.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

export default function GroupDetail() {
  const { id } = useParams();
  const { center, showToast } = useApp();
  const [g, setG] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setG(null);
    api(withCenter(`/groups/${id}`, center))
      .then(setG)
      .catch((err) => setError(err.message));
  }, [id, center]);

  const toggle = async () => {
    setBusy(true);
    try {
      const updated = await api(`/groups/${id}/join`, { method: 'POST' });
      setG(await api(withCenter(`/groups/${id}`, center)));
      showToast(updated.is_member ? `You’re in ${g.name}.` : `You left ${g.name}.`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/g/${id}`;
    if (navigator.share) return navigator.share({ title: g.name, text: `Join ${g.name} on neigh`, url }).catch(() => {});
    try {
      await navigator.clipboard.writeText(url);
      showToast('Group link copied.');
    } catch {
      showToast(url);
    }
  };

  if (error)
    return (
      <div className="page">
        <TopBar back title="Group" />
        <Empty icon="users" title="Group not found">
          {error}
        </Empty>
      </div>
    );
  if (!g)
    return (
      <div className="page">
        <TopBar back title="" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  return (
    <div className="page group">
      <TopBar back title="" />
      <section className="group-hero">
        <span className="group-mark xl">
          <Icon name={g.icon} size={40} strokeWidth={1.5} />
        </span>
        <h1>{g.name}</h1>
        <div className="group-meta">
          {g.category} · {g.place} · {km(g.dist)} away
        </div>
        {g.description && <p>{g.description}</p>}
        <div className="group-count">
          <span className="faces">
            {g.members.slice(0, 5).map((u) => (
              <Avatar key={u.username} user={u} size={24} />
            ))}
          </span>
          {plural(g.member_count, 'member')}
        </div>
        <div className="group-actions">
          {g.is_member ? (
            <button className="btn soft" onClick={toggle} disabled={busy || g.is_owner}>
              <Icon name="check" size={17} strokeWidth={2.2} /> {g.is_owner ? 'Your group' : 'You’re in'}
            </button>
          ) : (
            <button className="btn primary" onClick={toggle} disabled={busy}>
              Join
            </button>
          )}
          <button className="btn soft" onClick={share} aria-label="Invite">
            <Icon name="share" size={17} /> Invite
          </button>
        </div>
        {g.is_member && (
          <div className="group-actions">
            <Link to={`/new?kind=event&style=meet&group=${g.id}`} className="btn outline">
              <Icon name="flag" size={17} /> Host a meet
            </Link>
            <Link to={`/new?kind=post&group=${g.id}`} className="btn outline">
              <Icon name="wave" size={17} /> {W.compose}
            </Link>
          </div>
        )}
      </section>

      {g.meetups.length > 0 && (
        <section>
          <h3 className="section-title pad">Coming up</h3>
          {g.meetups.map((p) => (
            <MeetupRow key={p.id} post={p} showDate />
          ))}
        </section>
      )}

      <section className="members">
        <h3 className="section-title pad">Members</h3>
        <div className="member-scroll">
          {g.members.map((u) => (
            <Link to={`/u/${u.username}`} key={u.id} className="member">
              <Avatar user={u} size={48} />
              <span>{u.name.split(' ')[0]}</span>
              {u.role === 'owner' && <small>Host</small>}
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h3 className="section-title pad">Neighs</h3>
        {g.posts.length === 0 ? (
          <Empty icon="wave" title="Quiet so far">
            {g.is_member ? 'Say hello, or host the first meet.' : 'Join to start the conversation.'}
          </Empty>
        ) : (
          g.posts.map((p) => <NeighCard key={p.id} post={p} inGroup onDeleted={(pid) => setG((x) => ({ ...x, posts: x.posts.filter((y) => y.id !== pid) }))} />)
        )}
      </section>
    </div>
  );
}
