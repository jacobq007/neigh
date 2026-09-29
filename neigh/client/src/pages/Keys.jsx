import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { timeAgo } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { Spinner, TopBar } from '../components/ui.jsx';

// Sign-up is by key only. Everyone holds a few; each opens the door for one neighbour.
export default function Keys() {
  const { me, meta, showToast } = useApp();
  const [data, setData] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api('/invites')
      .then(setData)
      .catch((err) => showToast(err.message, 'error'));
  }, [showToast]);

  if (!data)
    return (
      <div className="page">
        <TopBar back title="Keys" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const link = `${window.location.origin}/join/${data.code}`;
  const message = `I’m on ${meta.appName}: it shows what’s actually happening around ${me.place}. Meetups, news, rentals with no brokerage, local shops. It’s by invitation only, so here’s a key: ${link}`;
  const unlimited = data.left === null;
  const out = !unlimited && data.left === 0;
  const total = unlimited ? 5 : data.limit;
  const held = unlimited ? 5 : data.left;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(link);
    }
  };

  return (
    <div className="page keys">
      <TopBar back title="Keys" />
      <section className="keys-hero">
        <div className="keyring" aria-label={unlimited ? 'Unlimited keys' : `${data.left} of ${data.limit} keys left`}>
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i < held ? 'held' : 'used'} style={{ '--i': i }}>
              <Icon name="key" size={26} strokeWidth={1.7} />
            </span>
          ))}
        </div>
        <h1>{unlimited ? 'You hold every key' : out ? 'All your keys are out' : `You hold ${data.left} ${data.left === 1 ? 'key' : 'keys'}`}</h1>
        <p>
          There’s no public sign-up. Everyone here got in with a key from someone they know, which is what keeps it local and real. Hand
          yours to the people who make {me.place} what it is.
        </p>
      </section>

      <section className="key-card">
        <span className="field-label">Your key</span>
        <button className="key-link" onClick={copy}>
          <span>{link.replace(/^https?:\/\//, '')}</span>
          <Icon name={copied ? 'check' : 'link'} size={18} strokeWidth={2} />
        </button>
        <span className="key-code">
          Or say the code: <strong>{data.code}</strong>
        </span>
        <div className="key-actions">
          <a className={`btn wa${out ? ' disabled' : ''}`} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
            <Icon name="message" size={18} /> Send on WhatsApp
          </a>
          {typeof navigator.share === 'function' && (
            <button className="btn soft" onClick={() => navigator.share({ title: `A key to ${meta.appName}`, text: message, url: link }).catch(() => {})} disabled={out}>
              <Icon name="share" size={18} />
            </button>
          )}
        </div>
      </section>

      <section className="opened">
        <h3 className="section-title pad">
          Opened with your keys <span className="dim">{data.joined.length || ''}</span>
        </h3>
        {data.joined.length === 0 ? (
          <p className="dim pad">Nobody yet. The first key is the hardest one to hand over.</p>
        ) : (
          data.joined.map((u) => (
            <Link to={`/u/${u.username}`} className="person-row" key={u.id}>
              <Avatar user={u} size={42} />
              <span className="person-text">
                <strong>{u.name}</strong>
                <span className="dim">
                  @{u.username} · {u.place} · {timeAgo(u.created_at)}
                </span>
              </span>
              <Icon name="chevronRight" size={18} className="dim" />
            </Link>
          ))
        )}
        {data.invited_by && (
          <p className="key-from">
            <Icon name="key" size={15} /> Your key came from{' '}
            <Link to={`/u/${data.invited_by.username}`}>{data.invited_by.name}</Link>
          </p>
        )}
      </section>
    </div>
  );
}
