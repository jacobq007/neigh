import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { plural } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import NeighCard from '../components/NeighCard.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

const SUGGESTIONS = ['garba', 'open mic', '2 BHK', 'PG', 'chai', 'yoga', 'cricket', 'heritage walk'];

export default function Search() {
  const { center } = useApp();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRes(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      api(withCenter(`/search?q=${encodeURIComponent(term)}`, center), { signal: ctl.signal })
        .then(setRes)
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, center]);

  const empty = res && !res.users.length && !res.groups.length && !res.posts.length;

  return (
    <div className="page">
      <TopBar
        back
        title={
          <div className="search-box inline">
            <Icon name="search" size={17} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="People, groups, neighs" aria-label="Search" />
            {q && (
              <button className="icon-btn xs" onClick={() => setQ('')} aria-label="Clear">
                <Icon name="close" size={14} />
              </button>
            )}
          </div>
        }
      />
      {!res && !loading && (
        <div className="suggest">
          <h3 className="section-title">Try</h3>
          <div className="pick">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => setQ(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      {loading && !res && (
        <div className="center-pad">
          <Spinner />
        </div>
      )}
      {empty && (
        <Empty icon="search" title="Nothing found">
          No neighbours, groups or neighs match “{q}”.
        </Empty>
      )}
      {res && !empty && (
        <div className="results">
          {res.users.length > 0 && (
            <section>
              <h3 className="section-title pad">People and shops</h3>
              {res.users.map((u) => (
                <Link to={`/u/${u.username}`} className="person-row" key={u.id}>
                  <Avatar user={u} size={42} />
                  <span className="person-text">
                    <strong>{u.is_business && u.business_name ? u.business_name : u.name}</strong>
                    <span className="dim">
                      @{u.username} · {u.place}
                    </span>
                  </span>
                </Link>
              ))}
            </section>
          )}
          {res.groups.length > 0 && (
            <section>
              <h3 className="section-title pad">Groups</h3>
              {res.groups.map((g) => (
                <Link to={`/g/${g.id}`} className="person-row" key={g.id}>
                  <span className="group-mark sm">
                    <Icon name={g.icon} size={20} strokeWidth={1.7} />
                  </span>
                  <span className="person-text">
                    <strong>{g.name}</strong>
                    <span className="dim">
                      {g.category} · {g.place} · {plural(g.member_count, 'member')}
                    </span>
                  </span>
                </Link>
              ))}
            </section>
          )}
          {res.posts.length > 0 && (
            <section>
              <h3 className="section-title pad">Neighs</h3>
              {res.posts.map((p) => (
                <NeighCard key={p.id} post={p} />
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
