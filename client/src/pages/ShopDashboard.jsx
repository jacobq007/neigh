// The shop owner's side: today's counter code, redeeming codes, offers, and
// how the week went. Shop Plus adds the full picture.
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { compact, haptic, plural, rupees } from '../lib/format.js';
import { Icon } from '../components/icons.jsx';
import { validLabel } from '../components/Offer.jsx';
import { Spinner, TopBar } from '../components/ui.jsx';

function Tile({ label, value, sub }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <strong className="tile-value">{value}</strong>
      {sub && <span className="tile-sub">{sub}</span>}
    </div>
  );
}

function Redeem({ onDone }) {
  const { showToast } = useApp();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api('/shop/mine/redeem', { method: 'POST', body: { code } });
      haptic(20);
      setLast(r);
      setCode('');
      onDone();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="redeem" onSubmit={submit}>
      <label className="redeem-input">
        <Icon name="hash" size={18} />
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Type a customer’s code, e.g. KUNA-7K2P" aria-label="Customer code" autoCapitalize="characters" />
      </label>
      <button className="btn primary" disabled={code.length < 6 || busy}>
        {busy ? <Spinner small /> : 'Redeem'}
      </button>
      {last && (
        <p className="redeem-ok">
          <Icon name="check" size={16} /> {last.name} · {last.title}
          {last.kind === 'drop' ? ` · ${plural(last.qty, 'piece')}` : ''}
        </p>
      )}
    </form>
  );
}

export default function ShopDashboard() {
  const { showToast } = useApp();
  const [data, setData] = useState(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api('/shop/mine/insights')
      .then(setData)
      .catch((err) => (err.status === 404 ? setMissing(true) : showToast(err.message, 'error')));
  }, [showToast]);
  useEffect(load, [load]);

  if (missing) return <Navigate to="/shop/setup" replace />;
  if (!data)
    return (
      <div className="page">
        <TopBar back title="Your shop" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const h = data.headline;
  const d = data.detail;
  const plus = data.plan === 'plus';
  const maxDay = d ? Math.max(1, ...d.days.map((x) => x.count)) : 1;
  const left = plus ? null : Math.max(0, data.free_posts - data.posts_this_month);
  const trial = async () => {
    setBusy(true);
    try {
      await api('/shop/mine/plan', { method: 'POST', body: { plan: 'plus' } });
      showToast('Shop Plus is on for a month. Free.');
      load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page shop-dash">
      <TopBar
        back
        title={data.shop.name}
        sub="Your shop"
        right={
          <Link to="/shop/setup" className="icon-btn" aria-label="Edit shop">
            <Icon name="edit" size={20} />
          </Link>
        }
      />

      <section className="counter-code">
        <span className="dim">Today’s counter code</span>
        <strong>{data.counter_code.split('').join(' ')}</strong>
        <span className="dim">
          {data.shop.stamp_goal ? 'Neighbours type this to stamp their card or use a reward. It changes every day.' : 'Turn on a stamp card in your shop settings to use it.'}
        </span>
      </section>

      <Redeem onDone={load} />

      <div className="dash-new">
        <Link to="/shop/offer/new" className="btn primary">
          <Icon name="plus" size={18} /> New offer
        </Link>
        <Link to="/shop/offer/new?kind=drop" className="btn soft">
          <Icon name="gift" size={18} /> A drop
        </Link>
        <Link to={`/s/${data.shop.id}`} className="btn soft">
          Your page
        </Link>
      </div>
      {!plus && (
        <p className="dash-limit dim">
          {left > 0 ? `${plural(left, 'offer')} left this month on the free plan.` : 'You’ve used this month’s 2 free offers. Shop Plus lifts the limit.'}
        </p>
      )}

      <h2 className="listing-h">This week</h2>
      <div className="tiles">
        <Tile label="Neighbours reached" value={compact(h.reached)} sub={h.reached_change != null ? `${h.reached_change >= 0 ? 'up' : 'down'} ${Math.abs(h.reached_change)}% on last week` : 'Your first week of numbers'} />
        <Tile label="Offers claimed" value={h.claims} sub={`${h.redeemed} used at the counter`} />
        <Tile label="Visits stamped" value={h.visits} sub={`${plural(h.regulars, 'regular')}`} />
        <Tile label="New recommendations" value={h.recs_new} sub={`${h.recs} in all`} />
      </div>

      {plus && d ? (
        <>
          <h2 className="listing-h">Claims and visits by day</h2>
          <div className="bars">
            {d.days.map((x) => (
              <div key={x.key} className="day-bar">
                <span className="bar-fill" style={{ height: `${(x.count / maxDay) * 100}%` }} />
                <span className="bar-label">{x.label}</span>
              </div>
            ))}
          </div>
          {d.busiest && <p className="dim dash-note">Busiest {d.busiest}.</p>}
          <h2 className="listing-h">Where people come from</h2>
          <div className="where">
            {d.where.map((w) => (
              <div key={w.label} className="where-row">
                <span>{w.label}</span>
                <span className="where-bar">
                  <span style={{ width: `${w.pct}%` }} />
                </span>
                <strong>{w.pct}%</strong>
              </div>
            ))}
          </div>
          {d.offers.length > 0 && (
            <>
              <h2 className="listing-h">What each offer brought in</h2>
              <div className="offer-stats">
                {d.offers.map((o) => (
                  <div key={o.id} className="offer-stat-row">
                    <span>
                      <strong>{o.title}</strong>
                      <span className="dim">
                        {o.label} · {o.valid_to && o.valid_to < new Date().toISOString() ? 'ended' : validLabel(o.valid_to) || 'running'}
                      </span>
                    </span>
                    <span className="offer-stat-nums">
                      <span>
                        <strong>{o.seen}</strong> saw
                      </span>
                      <span>
                        <strong>{o.claims}</strong> claimed
                      </span>
                      <span>
                        <strong>{o.used}</strong> used
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
          <p className="plan-line dim">
            <Icon name="sparkle" size={15} /> Shop Plus until {new Date(data.plan_until).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
          </p>
        </>
      ) : (
        <section className="shop-plans">
          <div className="plan">
            <span className="plan-tag">Your plan</span>
            <strong>Free</strong>
            <p>Shop page, menu, 2 offers a month, recommendations, and this weekly summary.</p>
          </div>
          <div className="plan plus">
            <strong>
              Shop Plus <span>{rupees(data.plus_price)}/month</span>
            </strong>
            <p>Unlimited offers and drops, one Spotlight a week in the Market, and the full picture: best hours, where people come from, what each offer brought in.</p>
            <button type="button" className="btn primary block" onClick={trial} disabled={busy || !!data.plan_until}>
              {data.plan_until ? 'Free month used · payments coming soon' : 'Try a month free'}
            </button>
          </div>
          <p className="dim plans-note">No commission on anything you sell. Ever.</p>
        </section>
      )}
    </div>
  );
}
