import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { timeAgo } from '../lib/format.js';
import { W } from '../lib/words.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { styleLabel } from '../components/Meetup.jsx';
import NeighCard from '../components/NeighCard.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

export default function NeighPage() {
  const { id } = useParams();
  const { hash } = useLocation();
  const { me, center, showToast } = useApp();
  const navigate = useNavigate();
  const [post, setPost] = useState(null);
  const [chimes, setChimes] = useState([]);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    setPost(null);
    setError(null);
    Promise.all([api(withCenter(`/posts/${id}`, center)), api(`/posts/${id}/chimes`)])
      .then(([p, c]) => {
        setPost(p);
        setChimes(c);
      })
      .catch((err) => setError(err.message));
  }, [id, center]);

  // Arriving from a "Chime in" tap: go straight to the conversation.
  useEffect(() => {
    if (post && hash === '#chimes') {
      document.getElementById('chimes')?.scrollIntoView({ block: 'start' });
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [post, hash]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      setChimes(await api(`/posts/${id}/chimes`, { method: 'POST', body: { text } }));
      setText('');
      setPost((p) => ({ ...p, chime_count: p.chime_count + 1 }));
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 50);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const removeChime = async (cid) => {
    try {
      await api(`/chimes/${cid}`, { method: 'DELETE' });
      setChimes((list) => list.filter((c) => c.id !== cid));
      setPost((p) => ({ ...p, chime_count: p.chime_count - 1 }));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (error) {
    return (
      <div className="page">
        <TopBar back title="Neigh" />
        <Empty icon="wave" title="Not here anymore">
          {error}
        </Empty>
      </div>
    );
  }
  if (!post) {
    return (
      <div className="page">
        <TopBar back title="" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );
  }

  return (
    <div className="page neigh-page">
      <TopBar back title={post.type === 'event' ? styleLabel(post) : 'Neigh'} />
      <NeighCard post={post} full onChange={setPost} onDeleted={() => navigate('/', { replace: true })} />
      <section className="chimes" id="chimes">
        <h3 className="section-title">
          Chimes <span className="dim">{chimes.length || ''}</span>
        </h3>
        {chimes.length === 0 && <p className="dim chimes-empty">Nobody has chimed in yet.</p>}
        {chimes.map((c) => (
          <div className="chime-row" key={c.id}>
            <Avatar user={c} size={34} link />
            <div className="chime-body">
              <div className="chime-head">
                <Link to={`/u/${c.username}`}>{c.name}</Link>
                <span className="dim">
                  @{c.username} · {timeAgo(c.created_at)}
                </span>
              </div>
              <p>{c.text}</p>
            </div>
            {(c.mine || post.mine) && (
              <button className="icon-btn xs dim" onClick={() => removeChime(c.id)} aria-label="Remove">
                <Icon name="trash" size={16} />
              </button>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </section>
      <form className="composer" onSubmit={send}>
        <Avatar user={me} size={32} />
        <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={`${W.chime}…`} maxLength={300} aria-label="Chime in" />
        <button className="send" disabled={!text.trim() || sending} aria-label="Send">
          <Icon name="arrowRight" size={18} strokeWidth={2.4} />
        </button>
      </form>
    </div>
  );
}
