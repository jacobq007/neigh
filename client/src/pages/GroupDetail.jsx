import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { haptic, km, plural } from '../lib/format.js';
import { prepareImage } from '../lib/image.js';
import { W } from '../lib/words.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { MeetupRow } from '../components/Meetup.jsx';
import NeighCard from '../components/NeighCard.jsx';
import { Empty, Sheet, Spinner, TopBar } from '../components/ui.jsx';

const LIMIT = 300;

// Say something to the group without leaving its page. The box names who it
// goes to; a photo, a heads-up or a meet are one tap away.
function GroupSay({ group, onPosted }) {
  const { me, showToast } = useApp();
  const [text, setText] = useState('');
  const [alert, setAlert] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const textRef = useRef(null);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  // Grow with what's written.
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return showToast('Please choose a photo.', 'error');
    const ready = await prepareImage(file);
    setPhoto(ready);
    setPreview(URL.createObjectURL(ready));
  };
  const clearPhoto = () => {
    setPhoto(null);
    setPreview(null);
  };

  const left = LIMIT - text.length;
  const valid = left >= 0 && (text.trim() || photo);
  const submit = async (e) => {
    e.preventDefault();
    if (!valid || saving) return;
    const form = new FormData();
    form.set('type', alert ? 'news' : 'post');
    form.set('text', text);
    if (alert) form.set('alert', 'true');
    form.set('place_id', group.place_id);
    form.set('group_id', group.id);
    if (photo) form.set('image', photo);
    setSaving(true);
    try {
      const post = await api('/posts', { method: 'POST', form });
      haptic(12);
      onPosted(post);
      setText('');
      setAlert(false);
      clearPhoto();
      showToast(`Posted in ${group.name}.`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="say" onSubmit={submit}>
      <Avatar user={me} size={34} />
      <div className="say-main">
        <span className="say-to">To {group.name}</span>
        <textarea
          ref={textRef}
          id="group-say"
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={alert ? 'What should the group know?' : 'Say something to the group…'}
          aria-label={`Say something to ${group.name}`}
        />
        {preview && (
          <div className="say-photo">
            <img src={preview} alt="Selected" />
            <button type="button" className="photo-x" onClick={clearPhoto} aria-label="Remove photo">
              <Icon name="close" size={14} strokeWidth={2.4} />
            </button>
          </div>
        )}
        <div className="say-tools">
          <button type="button" className="say-chip" onClick={() => fileRef.current.click()}>
            <Icon name="photo" size={15} /> Photo
          </button>
          <Link to={`/new?kind=event&style=meet&group=${group.id}`} className="say-chip">
            <Icon name="cup" size={15} /> Plan a meet
          </Link>
          <button type="button" className={`say-chip${alert ? ' on' : ''}`} onClick={() => setAlert((a) => !a)} aria-pressed={alert}>
            <Icon name="alert" size={15} /> Heads-up
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
          {(text || photo) && (
            <span className="say-send">
              {left <= 20 && <span className={`say-left${left < 0 ? ' over' : ''}`}>{left}</span>}
              <button className="btn primary sm" disabled={!valid || saving}>
                {saving ? <Spinner small /> : W.compose}
              </button>
            </span>
          )}
        </div>
      </div>
    </form>
  );
}

function GroupRoster({ groupId, viewer, onClose }) {
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const listRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    listRef.current?.focus();
    api(`/groups/${groupId}/members`, { signal: controller.signal })
      .then(({ members }) => setMembers(members))
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      });
    return () => controller.abort();
  }, [groupId]);

  return (
    <Sheet open onClose={onClose} title="Members" tall>
      <div className="group-roster" ref={listRef} tabIndex={-1}>
        {error && <p role="alert">{error}</p>}
        {!members && !error && <Spinner />}
        {members?.length === 0 && <p className="dim">No members yet.</p>}
        {members?.map((member) => (
          <Link key={member.id} to={`/u/${member.username}`} className="group-roster-member">
            <Avatar user={member} size={40} />
            <span className="group-roster-name">
              <strong>{member.business_name || member.name}</strong>
              <small>
                {member.id === viewer ? 'You' : `@${member.username}`}
                {member.role === 'owner' && ' · Host'}
              </small>
            </span>
            {!!member.connected && <span className="group-roster-connected">Connected</span>}
          </Link>
        ))}
      </div>
    </Sheet>
  );
}

export default function GroupDetail() {
  const { id } = useParams();
  const { center, me, showToast } = useApp();
  const [g, setG] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rosterFor, setRosterFor] = useState(null);
  const rosterButton = useRef(null);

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
        <button type="button" className="group-count" ref={rosterButton}
          aria-haspopup="dialog" aria-label={`View ${plural(g.member_count, 'member')}`}
          onClick={() => setRosterFor(id)}>
          <span className="faces">
            {g.members.slice(0, 5).map((u) => (
              <Avatar key={u.username} user={u} size={24} />
            ))}
          </span>
          {plural(g.member_count, 'member')}
          <Icon name="chevronRight" size={14} />
        </button>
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
      </section>

      {g.is_member ? (
        <GroupSay group={g} onPosted={(post) => setG((x) => ({ ...x, posts: [post, ...x.posts] }))} />
      ) : (
        <div className="say join">
          <span>Join to say something here.</span>
          <button className="btn primary sm" onClick={toggle} disabled={busy}>
            Join
          </button>
        </div>
      )}

      {g.meetups.length > 0 && (
        <section>
          <h3 className="section-title pad">Coming up</h3>
          {g.meetups.map((p) => (
            <MeetupRow key={p.id} post={p} showDate />
          ))}
        </section>
      )}

      {rosterFor === id && (
        <GroupRoster groupId={id} viewer={me.id} onClose={() => {
          setRosterFor(null);
          rosterButton.current?.focus({ preventScroll: true });
        }} />
      )}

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

      {g.is_member && (
        <Link to={`/new?group=${g.id}`} className="fab group-fab" aria-label={`${W.compose} in ${g.name}`}>
          <span className="fab-mark">
            <Icon name={g.icon} size={16} strokeWidth={2} />
          </span>
          <span>{W.compose} here</span>
        </Link>
      )}
    </div>
  );
}
