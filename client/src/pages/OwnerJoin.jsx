// Owners list a home without a key: a phone number, a code, a name and
// where the place is. The same screen logs anyone in with their number.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { Icon } from '../components/icons.jsx';
import PlacePicker, { PlaceButton } from '../components/PlacePicker.jsx';
import { Field, Spinner, TopBar } from '../components/ui.jsx';

export default function OwnerJoin({ login = false }) {
  const { meta, signIn } = useApp();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [place, setPlace] = useState(null);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const digits = phone.replace(/\D/g, '').slice(-10);

  const start = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setSent(await api('/auth/phone/start', { method: 'POST', body: { phone: digits } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { phone: digits, code, name };
      if (place?.exact) Object.assign(body, { lat: place.lat, lng: place.lng });
      else if (place) body.place_id = place.place_id;
      const res = await api('/auth/phone/verify', { method: 'POST', body });
      signIn(res);
      navigate(res.created || (!login && res.user.access === 'lister') ? '/market/list-home' : '/', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const isNew = sent && !sent.exists;
  if (!meta.phoneLogin) {
    return (
      <div className="page auth">
        <TopBar back title="" transparent />
        <div className="auth-head">
          <span className="wordmark big">{meta.appName}</span>
          <p>Signing in with a phone number isn’t set up on this server yet.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page auth owner-join">
      <TopBar back title="" transparent />
      <div className="auth-head left">
        {login ? (
          <>
            <h1>Log in with your number</h1>
            <p>We’ll text you a code.</p>
          </>
        ) : (
          <>
            <span className="owner-join-mark">
              <Icon name="house" size={26} />
            </span>
            <h1>List your home.</h1>
            <p>Free, and no brokers. Two minutes. You don’t need a key to list a place; neighbours with keys can visit and ask you questions.</p>
          </>
        )}
      </div>

      <form className="form" onSubmit={sent ? verify : start}>
        <div className="numbered">
          <span className="num">1</span>
          <Field label="Your mobile number">
            <span className="phone-input">
              <span>+91</span>
              <input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (sent) setSent(null);
                }}
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="98765 43210"
                aria-label="Mobile number"
              />
            </span>
          </Field>
        </div>

        {sent && (
          <>
            <div className="numbered">
              <span className="num">2</span>
              <Field label="The code we sent" hint={sent.dev_code ? `Development server: your code is ${sent.dev_code}.` : 'It can take a minute to arrive.'}>
                <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" aria-label="Code" autoFocus />
              </Field>
            </div>
            {isNew && (
              <>
                <div className="numbered">
                  <span className="num">3</span>
                  <Field label="Your name">
                    <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" placeholder="What should neighbours call you?" />
                  </Field>
                </div>
                <div className="numbered">
                  <span className="num">4</span>
                  <div className="field">
                    <span className="field-label">Where is the place?</span>
                    <PlaceButton value={place} onClick={() => setPicker(true)} placeholder="Choose the neighbourhood" />
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {!login && (
          <p className="owner-note">
            <Icon name="shield" size={17} />
            <span>One number, one owner. Anyone with more than 3 homes up at once is shown as an agent, so brokers can’t pass as owners.</span>
          </p>
        )}
        {error && <div className="form-error">{error}</div>}
        {sent ? (
          <button className="btn primary block lg" disabled={busy || code.length < 6 || (isNew && (!name.trim() || !place))}>
            {busy ? <Spinner small /> : isNew ? 'Verify and continue' : 'Log in'}
          </button>
        ) : (
          <button className="btn primary block lg" disabled={busy || digits.length !== 10}>
            {busy ? <Spinner small /> : 'Send me a code'}
          </button>
        )}
        {sent && (
          <button type="button" className="btn ghost block" onClick={start} disabled={busy}>
            Send the code again
          </button>
        )}
        <p className="auth-foot">
          {login ? (
            <>
              Have a username? <Link to="/login">Log in with it</Link>
            </>
          ) : (
            <>
              Your listing shows “new here” until a neighbour vouches for you. Got a key? <Link to="/join">Join fully</Link>
            </>
          )}
        </p>
      </form>
      <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} allowPin title="Where is the place?" />
    </div>
  );
}
