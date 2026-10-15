// Owners who joined with just a phone number have the Market. The rest of
// neigh opens with a key from a neighbour, which they can enter here.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { GROUPS } from '../lib/features.js';
import { Icon } from '../components/icons.jsx';
import { Spinner } from '../components/ui.jsx';

export default function KeyGate() {
  const { me, setMe, meta, showToast, logout } = useApp();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const upgrade = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      setMe(await api('/auth/upgrade', { method: 'POST', body: { code: code.trim().replace(/^.*\/join\//, '') } }));
      showToast(`Welcome to ${meta.appName}, neighbour.`);
    } catch (err) {
      showToast(err.message, 'error');
      setBusy(false);
    }
  };
  return (
    <div className="page gate">
      <div className="gate-top">
        <span className="gate-mark">
          <Icon name="key" size={28} />
        </span>
        <h1>You’re in as an owner</h1>
        <p>
          Your listings are live in the Market, and people with keys can book visits and ask you questions. The rest of {meta.appName} (what’s happening
          nearby, meetups{GROUPS && ', groups'}) opens with a key from a neighbour.
        </p>
      </div>
      <form className="key-form" onSubmit={upgrade}>
        <Icon name="key" size={20} />
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Got a key? Enter it here" aria-label="Your key" autoCapitalize="characters" />
        <button className="btn primary" disabled={!code.trim() || busy} aria-label="Use this key">
          {busy ? <Spinner small /> : <Icon name="arrowRight" size={18} strokeWidth={2.4} />}
        </button>
      </form>
      <div className="gate-links">
        <Link to="/market/mine" className="owner-cta">
          <span className="owner-cta-mark">
            <Icon name="bookmark" size={20} />
          </span>
          <span>
            <strong>Your listings</strong>
            <span className="dim">Visits, questions and whether it’s still up</span>
          </span>
          <Icon name="chevronRight" size={18} className="dim" />
        </Link>
        <Link to="/market/list-home" className="owner-cta">
          <span className="owner-cta-mark">
            <Icon name="house" size={20} />
          </span>
          <span>
            <strong>List another home</strong>
            <span className="dim">Free, no brokerage</span>
          </span>
          <Icon name="chevronRight" size={18} className="dim" />
        </Link>
        <Link to="/market" className="owner-cta">
          <span className="owner-cta-mark">
            <Icon name="tag" size={20} />
          </span>
          <span>
            <strong>Browse the Market</strong>
            <span className="dim">See what similar homes nearby go for</span>
          </span>
          <Icon name="chevronRight" size={18} className="dim" />
        </Link>
      </div>
      <button className="btn ghost block" onClick={logout}>
        Log out {me.name.split(' ')[0]}
      </button>
    </div>
  );
}
