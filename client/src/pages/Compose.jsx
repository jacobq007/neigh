import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { GROUPS } from '../lib/features.js';
import { prepareImage } from '../lib/image.js';
import { W } from '../lib/words.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import PlacePicker from '../components/PlacePicker.jsx';
import { Field, Segmented, Sheet, Spinner, Switch } from '../components/ui.jsx';

const LIMIT = 300;

const KIND_TABS = [
  { value: 'post', label: 'Neigh', icon: 'wave' },
  { value: 'news', label: 'News', icon: 'news' },
  { value: 'event', label: 'Meetup', icon: 'cup' },
];
const REPEATS = [
  { value: '', label: 'Once' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'fortnightly', label: 'Fortnightly' },
  { value: 'monthly', label: 'Monthly' },
];

// The remaining-characters ring, like a fuel gauge.
function CharRing({ used }) {
  const left = LIMIT - used;
  const r = 9;
  const c = 2 * Math.PI * r;
  const frac = Math.min(used / LIMIT, 1);
  const state = left < 0 ? 'over' : left <= 20 ? 'low' : '';
  return (
    <span className={`char-ring ${state}`} title={`${left} characters left`}>
      <svg width="24" height="24" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r={r} className="track" />
        <circle cx="12" cy="12" r={r} className="fill" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      {left <= 20 && <span className="char-left">{left}</span>}
    </span>
  );
}

const pad = (n) => String(n).padStart(2, '0');
const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export default function Compose() {
  const { me, showToast, isNew, center } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get('kind') || params.get('type');
  const [kind, setKind] = useState(KIND_TABS.some((k) => k.value === asked) ? asked : 'post');
  const [text, setText] = useState('');
  const [f, setF] = useState({
    title: '',
    price: '',
    starts_at: '',
    repeat: '',
    style: params.get('style') === 'event' ? 'event' : 'meet',
    venue: '',
    find_us: '',
    first_timers: true,
    pay_own: true,
    venue_private: false,
    capacity: '',
    alert: false,
  });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [place, setPlace] = useState({ place_id: me.place_id, label: me.place, lat: me.lat, lng: me.lng, exact: false });
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState(GROUPS ? params.get('group') || '' : '');
  const [picker, setPicker] = useState(false);
  const [audience, setAudience] = useState(false);
  // New rules: a neigh is posted from one of your own places, or from the
  // neighbourhood you're in right now. (A meetup still takes any venue.)
  const origins = useMemo(() => {
    const list = [{ from: 'home', label: me.place, icon: 'house', hint: 'Your home neighbourhood' }];
    if (me.work) list.push({ from: 'work', label: me.work.place, icon: 'shop', hint: 'Where you work or study' });
    if (me.presence?.kind === 'visiting') list.push({ from: 'here', label: me.presence.place, icon: 'pin', hint: `You’re here now. It will say “visiting from ${me.place}”.` });
    return list;
  }, [me]);
  const [from, setFrom] = useState(center?.kind === 'visiting' ? 'here' : center?.kind === 'work' ? 'work' : 'home');
  const [originSheet, setOriginSheet] = useState(false);
  const origin = origins.find((o) => o.from === from) || origins[0];
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const textRef = useRef(null);
  const set = (k) => (v) => setF((prev) => ({ ...prev, [k]: v?.target ? v.target.value : v }));

  useEffect(() => {
    if (!GROUPS) return;
    api('/groups?scope=mine')
      .then((d) => {
        setGroups(d.groups);
        // Planning something for a group? Start where the group meets.
        const g = d.groups.find((x) => String(x.id) === params.get('group'));
        if (g && g.place_id !== me.place_id) setPlace({ place_id: g.place_id, label: g.place, lat: g.lat, lng: g.lng, exact: false });
      })
      .catch(() => {});
  }, [params, me.place_id]);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  useEffect(() => textRef.current?.focus(), []);

  // Grow the text box with what's written, like a note.
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 96)}px`;
  }, [text]);

  const minStart = useMemo(() => localInput(new Date()), []);

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return showToast('Please choose a photo.', 'error');
    const ready = await prepareImage(file);
    setPhoto(ready);
    setPreview(URL.createObjectURL(ready));
  };

  const valid =
    text.length <= LIMIT &&
    (kind === 'event' ? f.title.trim() && f.starts_at : text.trim() || photo);

  const submit = async () => {
    if (!valid || saving) return;
    const form = new FormData();
    form.set('type', kind);
    form.set('text', text);
    const fields = {
      news: ['alert'],
      event: ['title', 'price', 'repeat', 'style', 'venue', 'find_us', 'first_timers', 'pay_own', 'venue_private', 'capacity'],
      post: [],
    }[kind];
    for (const k of fields) form.set(k, typeof f[k] === 'boolean' ? String(f[k]) : f[k]);
    if (kind === 'event') form.set('starts_at', new Date(f.starts_at).toISOString());
    if (fixed) form.set('from', origin.from);
    else if (place.exact) {
      form.set('lat', place.lat);
      form.set('lng', place.lng);
    } else form.set('place_id', place.place_id);
    if (groupId) form.set('group_id', groupId);
    if (photo) form.set('image', photo);
    setSaving(true);
    try {
      const post = await api('/posts', { method: 'POST', form });
      showToast(post.group ? `Posted in ${post.group.name}.` : `Out in ${post.place}.`);
      navigate(`/n/${post.id}`, { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  const group = groups.find((g) => String(g.id) === String(groupId));
  const fixed = isNew && kind !== 'event';
  const whereLabel = fixed ? origin.label : place.label;
  const placeholder = group
    ? {
        post: `Say something to ${group.name}…`,
        news: `What should ${group.name} know?`,
        event: 'What should people expect? Who is it for?',
      }[kind]
    : {
        post: `What’s the word around ${whereLabel}?`,
        news: 'What should the neighbourhood know?',
        event: 'What should people expect? Who is it for?',
      }[kind];
  const pickGroup = (id) => {
    setGroupId(id);
    setAudience(false);
  };
  const go = (to) => {
    setAudience(false);
    navigate(to);
  };

  return (
    <div className="page compose">
      <header className="topbar compose-bar">
        <button className="text-btn" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))}>
          Cancel
        </button>
        <span />
        <button className="btn primary sm pill" onClick={submit} disabled={!valid || saving}>
          {saving ? <Spinner small /> : W.compose}
        </button>
      </header>

      <button type="button" className={`audience${group ? ' group' : ''}`} onClick={() => setAudience(true)}>
        <span className="audience-to">To</span>
        <span className="audience-mark">
          <Icon name={group ? group.icon || 'circle' : 'around'} size={15} strokeWidth={2} />
        </span>
        <span className="audience-text">
          <strong>{group ? group.name : `Everyone around ${whereLabel}`}</strong>
          <small>{group ? `The group, and neighbours nearby as from the group` : 'Nearest neighbours first, then wider'}</small>
        </span>
        <Icon name="chevronDown" size={18} />
      </button>

      <Segmented items={KIND_TABS} value={kind} onChange={setKind} className="kind-seg" />

      <div className="compose-body">
        <Avatar user={me} size={40} />
        <div className="compose-main">
          <textarea
            ref={textRef}
            className="compose-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            aria-label="What you want to say"
            rows={3}
          />
          {preview && (
            <div className="compose-photo">
              <img src={preview} alt="Selected" />
              <button
                className="photo-x"
                onClick={() => {
                  setPhoto(null);
                  setPreview(null);
                }}
                aria-label="Remove photo"
              >
                <Icon name="close" size={16} strokeWidth={2.4} />
              </button>
            </div>
          )}

          {kind === 'news' && (
            <div className="attach">
              <Switch checked={f.alert} onChange={set('alert')} label="This is a heads-up" hint="Urgent things like water cuts or road closures get marked so nobody misses them." />
            </div>
          )}

          {kind === 'event' && (
            <div className="attach">
              <Segmented
                items={[
                  { value: 'meet', label: 'Casual meet', icon: 'cup' },
                  { value: 'event', label: 'Event', icon: 'ticket' },
                ]}
                value={f.style}
                onChange={(v) => setF((prev) => ({ ...prev, style: v, pay_own: v === 'meet' ? prev.pay_own : false }))}
              />
              <p className="attach-hint">
                {f.style === 'meet'
                  ? 'A small, low-pressure get-together in a public place. People pay their own way and first-timers are always welcome.'
                  : 'Something with a programme: a gig, a class, a match, a workshop.'}
              </p>
              <Field label="Name">
                <input value={f.title} onChange={set('title')} maxLength={100} placeholder={f.style === 'meet' ? 'e.g. Sunday chai, Vastrapur' : 'e.g. Friday open mic'} />
              </Field>
              <div className="row-2">
                <Field label="Starts">
                  <input type="datetime-local" value={f.starts_at} min={minStart} onChange={set('starts_at')} />
                </Field>
                <Field label="Repeats">
                  <select value={f.repeat} onChange={set('repeat')}>
                    {REPEATS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Venue">
                <input value={f.venue} onChange={set('venue')} maxLength={120} placeholder="A café, a park gate, a society ground" />
              </Field>
              <Field label="How to find you" hint="What should a first-timer look for when they walk in?">
                <input value={f.find_us} onChange={set('find_us')} maxLength={160} placeholder="e.g. Corner table, look for the yellow notebook" />
              </Field>
              <div className="row-2">
                <Field label="Spots" hint="Leave empty for no limit">
                  <input type="number" inputMode="numeric" min="2" value={f.capacity} onChange={set('capacity')} placeholder="No limit" />
                </Field>
                <Field label="Entry (₹)" hint="Leave empty if free">
                  <input type="number" inputMode="numeric" min="0" value={f.price} onChange={set('price')} placeholder="Free" />
                </Field>
              </div>
              <Switch checked={f.first_timers} onChange={set('first_timers')} label="First-timers welcome" hint="Newcomers see this, and you’ll see who’s coming for the first time." />
              <Switch checked={f.pay_own} onChange={set('pay_own')} label="Everyone pays their own way" />
              <Switch checked={f.venue_private} onChange={set('venue_private')} label="Share the venue only with people going" hint="Others see the neighbourhood until they RSVP." />
            </div>
          )}

        </div>
      </div>

      <div className="compose-tools">
        <button className="tool" onClick={() => fileRef.current.click()} aria-label="Add a photo">
          <Icon name="photo" size={21} />
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
        <button className="tool wide" onClick={() => (fixed ? setOriginSheet(true) : setPicker(true))}>
          <Icon name={fixed ? origin.icon : 'pin'} size={18} />
          <span>{whereLabel}</span>
        </button>
        <CharRing used={text.length} />
      </div>

      <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} allowPin title="Where is this?" />

      <Sheet open={originSheet} onClose={() => setOriginSheet(false)} title="Post from">
        <div className="dest">
          {origins.map((o) => (
            <button
              type="button"
              key={o.from}
              className={`dest-row${o.from === origin.from ? ' on' : ''}`}
              onClick={() => {
                setFrom(o.from);
                setOriginSheet(false);
              }}
            >
              <span className="dest-mark">
                <Icon name={o.icon} size={19} />
              </span>
              <span className="dest-text">
                <strong>{o.label}</strong>
                <small>{o.hint}</small>
              </span>
              {o.from === origin.from && <Icon name="check" size={18} />}
            </button>
          ))}
          <p className="dest-note">
            You post from your own places, or from where you are right now. You can look around any neighbourhood, but not post into it from afar.
            {!me.work && (
              <>
                {' '}
                <Link to="/settings">Add where you work or study</Link>
              </>
            )}
          </p>
        </div>
      </Sheet>

      <Sheet open={audience} onClose={() => setAudience(false)} title="Where should this go?" tall>
        <div className="dest">
          <button type="button" className={`dest-row${!group ? ' on' : ''}`} onClick={() => pickGroup('')}>
            <span className="dest-mark">
              <Icon name="around" size={20} />
            </span>
            <span className="dest-text">
              <strong>Everyone around {whereLabel}</strong>
              <small>Nearest neighbours see it first; it widens across the city from there.</small>
            </span>
            {!group && <Icon name="check" size={18} />}
          </button>

          {GROUPS && (
            <>
              <h4 className="dest-h">Your groups</h4>
              {groups.length === 0 && (
                <p className="dest-none">
                  You’re not in any groups yet.{' '}
                  <Link to="/meet?tab=groups" onClick={() => setAudience(false)}>
                    Find one
                  </Link>
                </p>
              )}
              {groups.map((g) => (
                <button type="button" key={g.id} className={`dest-row${String(g.id) === String(groupId) ? ' on' : ''}`} onClick={() => pickGroup(String(g.id))}>
                  <span className="dest-mark group">
                    <Icon name={g.icon || 'circle'} size={18} strokeWidth={2} />
                  </span>
                  <span className="dest-text">
                    <strong>{g.name}</strong>
                    <small>
                      {g.member_count} members · {g.place}
                    </small>
                  </span>
                  {String(g.id) === String(groupId) && <Icon name="check" size={18} />}
                </button>
              ))}
              {groups.length > 0 && <p className="dest-note">A group neigh shows on the group’s page, and to neighbours nearby marked as from the group.</p>}
            </>
          )}

          <h4 className="dest-h">Somewhere else</h4>
          <button type="button" className="dest-row" onClick={() => go('/market/list-home')}>
            <span className="dest-mark">
              <Icon name="house" size={19} />
            </span>
            <span className="dest-text">
              <strong>List a home to rent</strong>
              <small>In the Market, with photos, rent and visit times</small>
            </span>
            <Icon name="chevronRight" size={18} className="dim" />
          </button>
          <button type="button" className="dest-row" onClick={() => go('/market/sell')}>
            <span className="dest-mark">
              <Icon name="tag" size={19} />
            </span>
            <span className="dest-text">
              <strong>Sell or give something away</strong>
              <small>In the Market; people hold it for 24 hours</small>
            </span>
            <Icon name="chevronRight" size={18} className="dim" />
          </button>
          <button type="button" className="dest-row" onClick={() => go(me.has_shop ? '/shop/offer/new' : '/shop/setup')}>
            <span className="dest-mark">
              <Icon name="shop" size={19} />
            </span>
            <span className="dest-text">
              <strong>{me.has_shop ? 'An offer from your shop' : 'Put your shop on neigh'}</strong>
              <small>{me.has_shop ? 'Claimed with a code at your counter' : 'A free page and offers for neighbours'}</small>
            </span>
            <Icon name="chevronRight" size={18} className="dim" />
          </button>
        </div>
      </Sheet>
    </div>
  );
}
