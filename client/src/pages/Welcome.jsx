import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { Icon } from '../components/icons.jsx';
import { Spinner } from '../components/ui.jsx';

// The idea, drawn: four homes on one street. By day a door opens at a time,
// at night a home's windows light up, and that home's note rises above it.
// A key that fits opens every home on the street. Sizes are in px on a
// 346px-wide street; positions are shares of it, so it narrows on small phones.
const STREET = 346;
const HOMES = [
  { left: 0, w: 76, h: 168, windows: 2, door: 'arch', note: 'Lost: grey cat, one white paw. Answers to Motu.', where: 'Next door' },
  { left: 90, w: 66, h: 138, windows: 1, door: 'square', note: 'Chai meet at 6. First-timers welcome.', where: '120 m' },
  { left: 170, w: 92, h: 192, windows: 2, door: 'double', note: 'Room to rent, ₹9,000. No brokerage.', where: '300 m' },
  { left: 276, w: 70, h: 150, windows: 1, door: 'arch', note: 'Fresh khaman from 7 AM.', where: 'Jay Ambe Farsan · 200 m' },
];
const pct = (px) => `${((px / STREET) * 100).toFixed(2)}%`;
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

// Keys are a bit of the giver's name plus three more, so 4 to 8 characters.
const TEETH = 8;
const depth = (ch) => 4 + ((ch.charCodeAt(0) * 37) % 9);
const cleanKey = (v) =>
  v
    .replace(/^.*\/join\//i, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// One home at a time comes to life, round and round, until a key fits.
function useTurns(count, stopped) {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    if (stopped) return;
    if (reducedMotion()) {
      setAt(0);
      return;
    }
    const first = setTimeout(() => setAt(0), 600);
    const loop = setInterval(() => setAt((i) => (i + 1) % count), 2900);
    return () => {
      clearTimeout(first);
      clearInterval(loop);
    };
  }, [count, stopped]);
  return at;
}

// Asks the server whether a key fits, once typing pauses.
function useKeyCheck(code) {
  const [check, setCheck] = useState({ state: 'idle' });
  useEffect(() => {
    if (code.length < 4) {
      setCheck({ state: 'idle' });
      return;
    }
    setCheck({ state: 'checking' });
    const ctl = new AbortController();
    const t = setTimeout(() => {
      api('/auth/check-invite', { method: 'POST', body: { code }, signal: ctl.signal })
        .then((d) => setCheck({ state: 'fits', inviter: d.inviter }))
        .catch((err) => {
          if (err.name !== 'AbortError') setCheck({ state: 'wrong', status: err.status, message: err.message });
        });
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [code]);
  return check;
}

function keyStatus(code, check) {
  if (!code) return { text: 'Keys look like RIYA7K2' };
  if (check.state === 'fits') return { text: `That key fits. It’s ${check.inviter.name.split(' ')[0]}’s.`, cls: 'fits' };
  if (check.state === 'checking') return { text: 'Checking…' };
  if (check.state === 'wrong') {
    if (check.status === 410) return { text: check.message, cls: 'wrong' };
    if (check.status === 404) return code.length < 7 ? { text: 'Keep going' } : { text: 'That key doesn’t fit. Check it with whoever gave it to you.', cls: 'wrong' };
    return { text: 'Couldn’t check the key just now.', cls: 'wrong' };
  }
  return { text: 'Keep going' };
}

function Street({ open }) {
  const at = useTurns(HOMES.length, open);
  const home = HOMES[Math.max(0, at)];
  const centre = pct(home.left + home.w / 2);
  const above = 2 + home.h + 16;
  return (
    <div className={`street${open ? ' open' : ''}${at >= 0 ? ' talking' : ''}`} aria-hidden>
      <div className="street-note" style={{ left: `clamp(0px, calc(${centre} - 100px), calc(100% - 200px))`, bottom: above }}>
        <span key={at}>
          <strong>{home.note}</strong>
          <small>{home.where}</small>
        </span>
      </div>
      <i className="street-tail" style={{ left: centre, bottom: above - 5 }} />
      <div className="street-welcome">
        <span>Welcome in. {HOMES.length} homes have news for you.</span>
      </div>
      {HOMES.map((h, i) => (
        <div
          key={i}
          className={`street-house${open || at === i ? ' on' : ''}`}
          style={{ left: pct(h.left), width: pct(h.w), height: h.h, '--d': open ? `${i * 0.12}s` : '0s' }}
        >
          <span className="house-top" />
          <span className="house-body" />
          <span className="house-windows">
            {Array.from({ length: h.windows }, (_, j) => (
              <i key={j} />
            ))}
          </span>
          <span className={`house-door ${h.door}`}>
            <i className="house-leaf" />
            {h.door === 'double' && <i className="house-leaf b" />}
          </span>
        </div>
      ))}
      <span className="street-ground" />
    </div>
  );
}

function MiniKey({ code }) {
  return (
    <span className="mini-key" aria-hidden>
      <i className="bow" />
      <i className="dot" />
      <i className="blade" />
      <span className="teeth">
        {Array.from({ length: TEETH }, (_, i) => {
          const ch = code[i];
          return <i key={i} className={ch ? 'cut' : ''} style={{ height: ch ? depth(ch) : 2 }} />;
        })}
      </span>
    </span>
  );
}

export default function Welcome() {
  const { meta, signIn, showToast, setTheme } = useApp();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);
  const typing = useRef(null);
  const check = useKeyCheck(code);
  const fits = check.state === 'fits';
  const status = keyStatus(code, check);

  useEffect(() => () => clearInterval(typing.current), []);

  const go = (e) => {
    e.preventDefault();
    if (code) navigate(`/join/${encodeURIComponent(code)}`);
  };

  // Types the demo's sample key in, a character at a time.
  const sample = () => {
    clearInterval(typing.current);
    let i = 0;
    setCode('');
    typing.current = setInterval(() => {
      i += 1;
      setCode(meta.sampleKey.slice(0, i));
      if (i >= meta.sampleKey.length) clearInterval(typing.current);
    }, 160);
  };

  const flipTheme = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  const demo = async () => {
    setDemoBusy(true);
    try {
      signIn(await api('/auth/demo', { method: 'POST' }));
      navigate('/');
    } catch (err) {
      showToast(err.message, 'error');
      setDemoBusy(false);
    }
  };

  return (
    <div className="welcome">
      <div className="welcome-head">
        <span className="wordmark">{meta.appName}</span>
        <button type="button" className="welcome-theme" onClick={flipTheme} aria-label="Switch between day and night">
          <span className="only-day">
            <Icon name="moon" size={20} strokeWidth={1.9} />
          </span>
          <span className="only-night">
            <Icon name="sun" size={20} strokeWidth={1.9} />
          </span>
        </button>
      </div>

      <div className="street-wrap">
        <Street open={fits} />
      </div>

      <div className="welcome-copy">
        <h1>
          <span className="only-day">Your key opens the street.</span>
          <span className="only-night">Your key lights the street.</span>
        </h1>
        <p>
          Every neighbour holds {NUMBERS[meta.inviteLimit] || meta.inviteLimit} keys. Ask one for theirs and every home on your street opens up.
        </p>
      </div>

      <form className="welcome-form" onSubmit={go}>
        <label className={`key-field${fits ? ' fits' : ''}`}>
          <MiniKey code={code} />
          <input
            value={code}
            onChange={(e) => {
              clearInterval(typing.current);
              setCode(cleanKey(e.target.value));
            }}
            placeholder="Your key"
            aria-label="Your key"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <div className="key-status" aria-live="polite">
          <span className={status.cls || ''}>{status.text}</span>
          {meta.sampleKey && (
            <button type="button" onClick={sample}>
              Try a sample key
            </button>
          )}
        </div>
        <button className={`btn lg block welcome-go${fits ? ' fits' : ''}`} disabled={!code}>
          {fits ? 'Come in' : 'Use my key'}
        </button>
        <Link to="/login" className="btn soft lg block">
          I already live here
        </Link>
        {(meta.demo || meta.phoneLogin) && (
          <div className="welcome-links">
            {meta.demo && (
              <button type="button" onClick={demo} disabled={demoBusy}>
                {demoBusy ? <Spinner small /> : 'Look around first'}
              </button>
            )}
            {meta.demo && meta.phoneLogin && <span className="sep">·</span>}
            {meta.phoneLogin && <Link to="/list-your-home">List a home, no key</Link>}
          </div>
        )}
      </form>
    </div>
  );
}
