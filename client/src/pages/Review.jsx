// Reported neighs waiting for a decision. Neighbours on a jury vote to keep
// or hide; admins see every open review and can also suspend.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { timeAgo } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

function Case({ c, admin, onAct }) {
  const p = c.post;
  const need = Math.floor(c.size / 2) + 1;
  const open = c.status === 'open';
  return (
    <article className={`case${open ? '' : ' closed'}`}>
      <div className="case-reasons">
        {c.reasons.map((r) => (
          <span key={r.reason}>
            {r.label}
            {r.count > 1 ? ` · ${r.count}` : ''}
          </span>
        ))}
      </div>
      <div className="case-post">
        <Avatar user={p.author} size={34} />
        <div>
          <strong>{p.author.business_name || p.author.name}</strong>
          <span className="dim">
            {' '}
            · {p.place} · {timeAgo(p.created_at)}
          </span>
          {p.title && <div className="case-title">{p.title}</div>}
          <p>{p.text}</p>
          {p.image && <img src={p.image} alt="" />}
        </div>
      </div>
      {c.kind === 'jury' && (
        <div className="case-votes">
          <span className="case-dots">
            {Array.from({ length: c.size }, (_, i) => (
              <span key={i} className={i < c.hide ? 'hide' : i < c.hide + c.keep ? 'keep' : ''} />
            ))}
          </span>
          {c.hide} to hide, {c.keep} to keep · {need} decide
        </div>
      )}
      {open ? (
        admin ? (
          <div className="case-acts">
            <button className="btn soft sm" onClick={() => onAct(c, 'keep')}>
              Keep it
            </button>
            <button className="btn primary sm" onClick={() => onAct(c, 'hide')}>
              Hide it
            </button>
            <button className="btn ghost sm danger" onClick={() => onAct(c, 'suspend')}>
              Hide and suspend
            </button>
          </div>
        ) : c.my_vote ? (
          <p className="case-done">
            <Icon name="check" size={15} strokeWidth={2.4} /> You voted to {c.my_vote} it. Waiting for the others.
          </p>
        ) : (
          <div className="case-acts">
            <button className="btn soft" onClick={() => onAct(c, 'keep')}>
              Keep it
            </button>
            <button className="btn primary" onClick={() => onAct(c, 'hide')}>
              Hide it
            </button>
          </div>
        )
      ) : (
        <p className="case-done">{c.status === 'hidden' ? 'Hidden' : 'Kept'}{c.note ? `, by ${c.note}` : ''}.</p>
      )}
    </article>
  );
}

export default function Review({ admin = false }) {
  const { refreshMe, showToast } = useApp();
  const [cases, setCases] = useState(null);

  const load = useCallback(() => {
    api(admin ? '/admin/cases' : '/review')
      .then(setCases)
      .catch((err) => {
        showToast(err.message, 'error');
        setCases([]);
      });
  }, [admin, showToast]);
  useEffect(load, [load]);

  const act = async (c, choice) => {
    try {
      if (admin) await api(`/admin/cases/${c.id}`, { method: 'POST', body: { action: choice } });
      else await api(`/review/${c.id}`, { method: 'POST', body: { vote: choice } });
      showToast(admin ? 'Done.' : 'Thank you. Your vote is in.');
      load();
      refreshMe().catch(() => {});
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="page">
      <TopBar back title={admin ? 'Reported neighs' : 'Your reviews'} />
      {!cases ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : cases.length === 0 ? (
        <Empty icon="shield" title="Nothing to review">
          {admin ? 'No reported neighs are waiting.' : 'When neighbours report a neigh near you, you may be asked to help decide whether it stays.'}
        </Empty>
      ) : (
        <div className="cases">
          {!admin && (
            <p className="cases-intro">
              You were picked at random, with a few other neighbours in good standing. A majority decides; nobody takes a neigh down alone. Hide only what breaks the rules:
              spam, scams, hate, threats, or things that are false.
            </p>
          )}
          {cases.map((c) => (
            <Case key={c.id} c={c} admin={admin} onAct={act} />
          ))}
          {admin && (
            <p className="cases-intro">
              <Link to="/">Back to the feed</Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
