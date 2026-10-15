// Confirm and pay: what you're buying, whose names go on the passes, and how
// you pay. Payments run in test mode until a provider is connected.
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { eventParts, haptic, plural, rupees } from '../lib/format.js';
import { PAY_METHODS, timeRange } from '../lib/meet.js';
import EventCover from '../components/EventCover.jsx';
import { Icon } from '../components/icons.jsx';
import { Field, Spinner, TopBar } from '../components/ui.jsx';

export default function Checkout() {
  const { id } = useParams();
  const { state } = useLocation();
  const { me, showToast } = useApp();
  const navigate = useNavigate();
  const [ev, setEv] = useState(null);
  const [names, setNames] = useState([]);
  const [method, setMethod] = useState('upi_app');
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!state?.items) return;
    api(`/meet/events/${id}`)
      .then(setEv)
      .catch((err) => showToast(err.message, 'error'));
  }, [id, state, showToast]);

  // One line per pass, in the order they'll be issued.
  const lines = useMemo(() => {
    if (!ev?.passes || !state?.items) return [];
    return state.items.flatMap((i) => {
      const pass = ev.passes.find((p) => p.id === i.pass_id);
      return pass ? Array.from({ length: i.qty }, () => pass) : [];
    });
  }, [ev, state]);

  useEffect(() => {
    setNames(lines.map((_, i) => (i === 0 ? me.name : '')));
  }, [lines, me.name]);

  if (!state?.items) return <Navigate to={`/e/${id}`} replace />;
  if (!ev)
    return (
      <div className="page">
        <TopBar back title="Checkout" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const post = ev.post;
  const night = ev.nights.find((n) => n.id === state.night_id);
  const groups = state.items.map((i) => ({ pass: ev.passes.find((p) => p.id === i.pass_id), qty: i.qty })).filter((g) => g.pass);
  const subtotal = groups.reduce((a, g) => a + g.pass.price * g.qty, 0);
  const fee = subtotal > 0 ? ev.booking_fee : 0;
  const total = subtotal + fee;
  const needNames = !!post.extra.names_required;
  const ready = !paying && (!needNames || names.every((n) => n.trim()));
  const when = night
    ? `${ev.nights.length > 1 ? `Night ${night.number} · ` : ''}${eventParts(night.starts_at).weekday} ${eventParts(night.starts_at).day} ${eventParts(night.starts_at).month} · ${timeRange(night.starts_at, night.ends_at)}`
    : `Every night · from ${timeRange(ev.nights.find((n) => !n.done)?.starts_at || ev.nights[0].starts_at)}`;

  const pay = async () => {
    if (!ready) return;
    setPaying(true);
    try {
      const out = await api(`/meet/events/${id}/orders`, {
        method: 'POST',
        body: { night_id: state.night_id, items: state.items, names, method: subtotal ? method : 'free' },
      });
      haptic(20);
      showToast(out.codes.length > 1 ? `You’re in. ${plural(out.codes.length, 'pass', 'passes')} are ready.` : 'You’re in. Your pass is ready.');
      navigate(out.codes.length > 1 ? '/passes' : `/passes/${out.codes[0]}`, { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setPaying(false);
    }
  };

  return (
    <div className="page flow checkout">
      <TopBar back title={subtotal ? 'Confirm and pay' : 'Confirm'} />
      <div className="flow-body">
        <section className="co-summary">
          <div className="co-event">
            <EventCover cover={post.extra.cover} image={post.image} className="co-cover" />
            <span>
              <strong>{post.title}</strong>
              <small>{when}</small>
              <small>{post.extra.venue}</small>
            </span>
          </div>
          <div className="co-lines">
            {groups.map((g) => (
              <div key={g.pass.id}>
                <span>
                  {g.pass.name} × {g.qty}
                </span>
                <span>{g.pass.price ? rupees(g.pass.price * g.qty) : 'Free'}</span>
              </div>
            ))}
            {fee > 0 && (
              <div className="dim">
                <span>Booking fee</span>
                <span>{rupees(fee)}</span>
              </div>
            )}
            <div className="co-total">
              <span>Total</span>
              <span>{total ? rupees(total) : 'Free'}</span>
            </div>
          </div>
        </section>

        <h3 className="flow-sub">{needNames ? 'Names on the passes' : 'Who’s coming'}</h3>
        <p className="flow-p">{needNames ? 'The gate checks these, so use the names on people’s ID.' : 'Optional. It helps the gate find your pass if your phone dies.'}</p>
        {lines.map((pass, i) => (
          <Field key={i} label={`${pass.name}${lines.length > 1 ? ` ${lines.slice(0, i + 1).filter((p) => p.id === pass.id).length}` : ''}`}>
            <input
              value={names[i] || ''}
              onChange={(e) => setNames((list) => list.map((n, j) => (j === i ? e.target.value : n)))}
              placeholder={pass.admits > 1 ? `All ${pass.admits} names, e.g. Riya & Jay` : 'Full name'}
              maxLength={80}
              autoComplete={i === 0 ? 'name' : 'off'}
            />
          </Field>
        ))}

        {subtotal > 0 && (
          <>
            <h3 className="flow-sub">Pay with</h3>
            <div className="pay-methods" role="radiogroup" aria-label="Payment method">
              {PAY_METHODS.map((m) => (
                <button type="button" key={m.value} role="radio" aria-checked={method === m.value} className={`pay-method${method === m.value ? ' on' : ''}`} onClick={() => setMethod(m.value)}>
                  <span className="pay-radio" aria-hidden="true" />
                  <span>
                    <strong>{m.label}</strong>
                    <small>{m.note}</small>
                  </span>
                </button>
              ))}
            </div>
            {ev.payments === 'test' && (
              <p className="test-note">
                <Icon name="alert" size={16} />
                <span>Payments are in test mode. No money moves: your passes are confirmed straight away so you can try it all.</span>
              </p>
            )}
          </>
        )}
      </div>
      <div className="flow-foot">
        <button className="btn primary block lg" onClick={pay} disabled={!ready}>
          {paying ? <Spinner small /> : subtotal ? <><Icon name="lock" size={18} /> Pay {rupees(total)}</> : `Get ${plural(lines.length, 'free pass', 'free passes')}`}
        </button>
        <p className="flow-note">{needNames && !ready && !paying ? 'Add a name for every pass.' : `Sold by ${post.author.business_name || post.author.name}.`}</p>
      </div>
    </div>
  );
}
