import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import PlacePicker, { PlaceButton, placeValue } from '../components/PlacePicker.jsx';
import { Field, Spinner, TopBar } from '../components/ui.jsx';

function KeyEntry({ error }) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const c = code.trim().replace(/^.*\/join\//, '');
        if (c) navigate(`/join/${encodeURIComponent(c)}`);
      }}
    >
      {error && <div className="form-error">{error}</div>}
      <Field label="Your key" hint="It’s the code at the end of the link a neighbour sent you, like …/join/RIYA7K2">
        <div className="key-form">
          <Icon name="key" size={20} />
          <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" placeholder="e.g. RIYA7K2" autoFocus />
          <button className="btn primary" disabled={!code.trim()} aria-label="Continue">
            <Icon name="arrowRight" size={18} strokeWidth={2.4} />
          </button>
        </div>
      </Field>
    </form>
  );
}

export default function Join() {
  const { code } = useParams();
  const { meta, signIn, showToast } = useApp();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [checkError, setCheckError] = useState(null);
  const [checking, setChecking] = useState(!!code);
  const [f, setF] = useState({ name: '', username: '', password: '', phone: '' });
  const [touchedUsername, setTouchedUsername] = useState(false);
  const [place, setPlace] = useState(null);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) return;
    setChecking(true);
    setCheckError(null);
    api('/auth/check-invite', { method: 'POST', body: { code } })
      .then((d) => {
        setInvite(d);
        const home = meta.places.find((p) => p.id === d.inviter.place_id);
        if (home) setPlace(placeValue(home));
      })
      .catch((err) => setCheckError(err.message))
      .finally(() => setChecking(false));
  }, [code, meta.places]);

  // Suggest a username from the name until they type their own.
  const onName = (e) => {
    const name = e.target.value;
    setF((prev) => ({
      ...prev,
      name,
      username: touchedUsername ? prev.username : name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 20),
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!place) return setError('Pick your neighbourhood.');
    setBusy(true);
    setError(null);
    const body = { ...f, code: invite.code };
    if (place.exact) Object.assign(body, { lat: place.lat, lng: place.lng });
    else body.place_id = place.place_id;
    try {
      signIn(await api('/auth/signup', { method: 'POST', body }));
      showToast(`Welcome to ${meta.appName}. Here’s what’s happening around you.`);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="page auth">
      <TopBar back title="" transparent />
      {checking ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : !invite ? (
        <>
          <div className="auth-head">
            <span className="wordmark big">{meta.appName}</span>
            <p>{meta.appName} opens with a key from a neighbour.</p>
          </div>
          <KeyEntry error={checkError} />
        </>
      ) : (
        <>
          <div className="handed">
            <Avatar user={invite.inviter} size={56} />
            <span className="handed-key">
              <Icon name="key" size={16} strokeWidth={2} />
            </span>
            <p>
              <strong>{invite.inviter.name}</strong> handed you a key
            </p>
            <span className="dim">
              @{invite.inviter.username} · {invite.inviter.place}
            </span>
          </div>
          <form className="form" onSubmit={submit}>
            <Field label="Your name">
              <input value={f.name} onChange={onName} maxLength={40} autoComplete="name" placeholder="What neighbours call you" required />
            </Field>
            <Field label="Username">
              <input
                value={f.username}
                onChange={(e) => {
                  setTouchedUsername(true);
                  setF({ ...f, username: e.target.value });
                }}
                maxLength={20}
                autoCapitalize="none"
                autoComplete="username"
                placeholder="e.g. riya.patel"
                required
              />
            </Field>
            <Field label="Password" hint="At least 6 characters.">
              <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} minLength={6} autoComplete="new-password" required />
            </Field>
            <Field label="Your neighbourhood" hint="Your feed starts here, then widens across the city.">
              <PlaceButton value={place} onClick={() => setPicker(true)} />
            </Field>
            <Field label="WhatsApp number (optional)" hint="Only shown on your rentals and offers.">
              <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" placeholder="10-digit mobile" maxLength={14} />
            </Field>
            {error && <div className="form-error">{error}</div>}
            <button className="btn primary block lg" disabled={busy}>
              {busy ? <Spinner small /> : 'Come in'}
            </button>
            <p className="auth-foot">
              Already live here? <Link to="/login">Log in</Link>
            </p>
          </form>
          <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} />
        </>
      )}
    </div>
  );
}
