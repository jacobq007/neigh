import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { Field, Spinner, TopBar } from '../components/ui.jsx';

export default function Login() {
  const { meta, signIn } = useApp();
  const navigate = useNavigate();
  const [f, setF] = useState({ username: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      signIn(await api('/auth/login', { method: 'POST', body: f }));
      navigate('/');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="page auth">
      <TopBar back title="" transparent />
      <div className="auth-head">
        <span className="wordmark big">{meta.appName}</span>
        <p>Welcome back, neighbour.</p>
      </div>
      <form className="form" onSubmit={submit}>
        <Field label="Username">
          <input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="username" autoCapitalize="none" required />
        </Field>
        <Field label="Password">
          <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="current-password" required />
        </Field>
        {error && <div className="form-error">{error}</div>}
        <button className="btn primary block lg" disabled={busy}>
          {busy ? <Spinner small /> : 'Come in'}
        </button>
        {meta.phoneLogin && (
          <Link to="/login/phone" className="btn soft block">
            Log in with my phone number
          </Link>
        )}
        <p className="auth-foot">
          New here? <Link to="/join">Use a key</Link>
        </p>
      </form>
    </div>
  );
}
