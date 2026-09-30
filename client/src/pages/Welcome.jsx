import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { Icon } from '../components/icons.jsx';
import { Spinner } from '../components/ui.jsx';

// The idea, drawn: your neighbourhood in the middle, word from around it.
const WHISPERS = [
  { text: 'Open mic Friday, 8 PM', where: '400 m', icon: 'ticket', cls: 'w1' },
  { text: '2 BHK, no brokerage', where: '1.2 km', icon: 'house', cls: 'w2' },
  { text: 'Water cut Thursday', where: 'Navrangpura', icon: 'alert', cls: 'w3' },
  { text: 'Chai meet, first-timers welcome', where: '600 m', icon: 'cup', cls: 'w4' },
];

function Hero() {
  return (
    <div className="hero" aria-hidden>
      <span className="hero-ring r1" />
      <span className="hero-ring r2" />
      <span className="hero-ring r3" />
      <span className="hero-you" />
      {WHISPERS.map((w) => (
        <span className={`whisper ${w.cls}`} key={w.text}>
          <Icon name={w.icon} size={14} strokeWidth={2} />
          <span>
            {w.text}
            <small>{w.where}</small>
          </span>
        </span>
      ))}
    </div>
  );
}

export default function Welcome() {
  const { meta, signIn, showToast } = useApp();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);

  const go = (e) => {
    e.preventDefault();
    const c = code.trim().replace(/^.*\/join\//, '');
    if (c) navigate(`/join/${encodeURIComponent(c)}`);
  };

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
      <div className="welcome-top">
        <span className="wordmark big">{meta.appName}</span>
        <Hero />
        <h1>What’s the word around you?</h1>
        <p>
          Short notes from your neighbours: meetups, news, rentals, local shops. It starts on your street and widens across{' '}
          {meta.city.name}. No reels, no brokers, no commissions.
        </p>
      </div>

      <div className="welcome-actions">
        <form className="key-form" onSubmit={go}>
          <Icon name="key" size={20} />
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Got a key? Enter it here" aria-label="Your key" autoCapitalize="characters" />
          <button className="btn primary" disabled={!code.trim()} aria-label="Continue">
            <Icon name="arrowRight" size={18} strokeWidth={2.4} />
          </button>
        </form>
        <Link to="/login" className="btn soft block">
          I already live here
        </Link>
        {meta.demo && (
          <button className="btn ghost block" onClick={demo} disabled={demoBusy}>
            {demoBusy ? <Spinner small /> : 'Look around as a Navrangpura neighbour'}
          </button>
        )}
        <p className="welcome-note">
          {meta.appName} is by invitation only. Every member holds {meta.inviteLimit} keys. Ask a neighbour for one.
        </p>
        {meta.phoneLogin && (
          <Link to="/list-your-home" className="welcome-owner">
            <Icon name="house" size={18} />
            <span>
              Own a home to rent? <strong>List it without a key</strong>
            </span>
            <Icon name="chevronRight" size={16} />
          </Link>
        )}
      </div>
    </div>
  );
}
