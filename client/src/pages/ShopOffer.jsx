// A new offer or drop from your shop, with a live preview of what neighbours
// will see.
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { Icon } from '../components/icons.jsx';
import { offerTerms } from '../components/Offer.jsx';
import { Pick, Stepper } from '../components/PhotoPicker.jsx';
import { Field, Segmented, Spinner, Switch } from '../components/ui.jsx';

const TYPES = [
  ['percent', '%', 'Percent off'],
  ['flat', '₹', 'Flat off'],
  ['bogo', '2×1', 'Buy one, get one'],
  ['addon', '+1', 'Free add-on'],
  ['first', '1st', 'First visit'],
  ['combo', 'Set', 'Combo'],
];
const REACH = { 1.2: 'Your street', 3: 'Within 3 km', 6: 'Within 6 km' };

const pad = (n) => String(n).padStart(2, '0');
const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const endOfDay = (dateStr) => new Date(`${dateStr}T23:59:59+05:30`).toISOString();

export default function ShopOffer() {
  const { showToast } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [shop, setShop] = useState(undefined);
  const [kind, setKind] = useState(params.get('kind') === 'drop' ? 'drop' : 'offer');
  const [f, setF] = useState({
    offer_type: 'bogo',
    amount: '',
    title: '',
    text: '',
    valid: 'week',
    valid_to: '',
    hours: false,
    after: '17:00',
    reach_km: 3,
    limited: false,
    limit: 50,
    redeem: 'code',
    qty: 24,
    ready_at: localInput(new Date(Date.now() + 3 * 3600e3)),
    price: '',
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v }));

  useEffect(() => {
    api('/shop/mine')
      .then((d) => setShop(d.shop))
      .catch(() => setShop(null));
  }, []);

  if (shop === undefined)
    return (
      <div className="page center-fill">
        <Spinner />
      </div>
    );
  if (!shop) return <Navigate to="/shop/setup" replace />;

  const type = TYPES.find((t) => t[0] === f.offer_type);
  const label =
    f.offer_type === 'percent' && f.amount ? `${f.amount}% off` : f.offer_type === 'flat' && f.amount ? `₹${f.amount} off` : f.offer_type === 'bogo' ? '2 for 1' : type[2];
  const validTo = f.valid === 'today' ? endOfDay(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })) : f.valid === 'date' && f.valid_to ? endOfDay(f.valid_to) : new Date(Date.now() + 6 * 864e5).toISOString();
  const previewExtra =
    kind === 'drop'
      ? { kind: 'drop', ready_at: new Date(f.ready_at || Date.now()).toISOString() }
      : { kind: 'offer', label, after: f.hours ? f.after : null, valid_to: validTo, redeem: f.redeem };
  const valid = f.title.trim() && (kind === 'offer' ? (!['percent', 'flat'].includes(f.offer_type) || Number(f.amount) > 0) && (f.valid !== 'date' || f.valid_to) : f.qty > 0 && f.ready_at);

  // One-tap headlines from the menu.
  const suggestions = (shop.items || []).slice(0, 4).map((it) => {
    if (f.offer_type === 'bogo') return `2-for-1 ${it.name.toLowerCase()}`;
    if (f.offer_type === 'percent') return `${f.amount || 10}% off ${it.name.toLowerCase()}`;
    if (f.offer_type === 'flat') return `₹${f.amount || 20} off ${it.name.toLowerCase()}`;
    if (f.offer_type === 'addon') return `Free ${it.name.toLowerCase()} with any order`;
    if (f.offer_type === 'first') return `Your first ${it.name.toLowerCase()} is on us`;
    return `${it.name} combo`;
  });

  const publish = async () => {
    setSaving(true);
    try {
      const body =
        kind === 'drop'
          ? { kind, title: f.title, text: f.text, qty: f.qty, ready_at: new Date(f.ready_at).toISOString(), price: f.price, reach_km: f.reach_km }
          : {
              kind,
              offer_type: f.offer_type,
              label,
              title: f.title,
              text: f.text,
              valid: f.valid,
              valid_to: f.valid === 'date' ? f.valid_to : undefined,
              after: f.hours ? f.after : undefined,
              reach_km: f.reach_km,
              limit: f.limited ? f.limit : undefined,
              redeem: f.redeem,
            };
      await api('/shop/mine/offers', { method: 'POST', body });
      showToast(`Out to neighbours ${f.reach_km === 1.2 ? 'on your street' : `within ${f.reach_km} km`}.`);
      navigate(`/s/${shop.id}`, { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  return (
    <div className="page flow">
      <header className="topbar compose-bar">
        <button className="text-btn" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/shop'))}>
          Cancel
        </button>
        <div className="topbar-title">
          <h1>{kind === 'drop' ? 'New drop' : 'New offer'}</h1>
        </div>
        <button className="btn primary sm pill" onClick={publish} disabled={!valid || saving}>
          {saving ? <Spinner small /> : 'Publish'}
        </button>
      </header>

      <div className="flow-body">
        <Segmented
          value={kind}
          onChange={setKind}
          items={[
            { value: 'offer', label: 'Offer', icon: 'tag' },
            { value: 'drop', label: 'Drop', icon: 'gift' },
          ]}
        />
        <p className="field-hint">{kind === 'drop' ? 'A fresh batch of something. Neighbours hold one and pay at your counter.' : 'A deal for neighbours, claimed with a code at your counter.'}</p>

        {kind === 'offer' ? (
          <>
            <div className="form-group">
              <h3>What kind of offer?</h3>
              <div className="offer-types">
                {TYPES.map(([v, glyph, name]) => (
                  <button type="button" key={v} className={f.offer_type === v ? 'on' : ''} onClick={() => set('offer_type')(v)}>
                    <span className="glyph">{glyph}</span>
                    <span>{name}</span>
                  </button>
                ))}
              </div>
              {['percent', 'flat'].includes(f.offer_type) && (
                <span className="money-input">
                  <span>{f.offer_type === 'flat' ? '₹' : '%'}</span>
                  <input type="number" inputMode="numeric" value={f.amount} onChange={set('amount')} placeholder={f.offer_type === 'flat' ? '50' : '10'} aria-label="How much off" />
                </span>
              )}
            </div>
            <Field label="Headline" hint="Who is it for and what do they get, in one line.">
              <input value={f.title} onChange={set('title')} maxLength={90} placeholder="e.g. 2-for-1 cutting chai for students" />
            </Field>
            {suggestions.length > 0 && !f.title && (
              <div className="headline-ideas">
                {suggestions.map((s) => (
                  <button type="button" key={s} onClick={() => set('title')(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            <div className="form-group">
              <h3>When</h3>
              <Pick options={['today', 'week', 'date']} value={f.valid} onChange={set('valid')} required labels={{ today: 'Today', week: 'This week', date: 'Pick a date' }} />
              {f.valid === 'date' && <input className="inline-input" type="date" value={f.valid_to} onChange={set('valid_to')} min={new Date().toISOString().slice(0, 10)} />}
              <Switch checked={f.hours} onChange={set('hours')} label="Only certain hours" />
              {f.hours && (
                <Field label="From">
                  <input type="time" value={f.after} onChange={set('after')} />
                </Field>
              )}
            </div>
            <div className="form-group">
              <h3>How many</h3>
              <Switch checked={f.limited} onChange={set('limited')} label="Limit the number of claims" />
              {f.limited && (
                <div className="stepper-row">
                  <span>First {f.limit}</span>
                  <Stepper value={f.limit} onChange={set('limit')} min={5} max={1000} label="claims" />
                </div>
              )}
            </div>
            <div className="form-group">
              <h3>To redeem</h3>
              <Pick options={['code', 'mention']} value={f.redeem} onChange={set('redeem')} required labels={{ code: 'Show a code', mention: 'Just mention neigh' }} />
            </div>
          </>
        ) : (
          <>
            <Field label="What’s in the drop?">
              <input value={f.title} onChange={set('title')} maxLength={90} placeholder="e.g. Fresh bun maska batch" />
            </Field>
            <div className="stepper-row">
              <span>How many</span>
              <Stepper value={f.qty} onChange={set('qty')} min={1} max={500} label="pieces" />
            </div>
            <div className="row-2">
              <Field label="Ready at">
                <input type="datetime-local" value={f.ready_at} onChange={set('ready_at')} />
              </Field>
              <Field label="Price each (₹)">
                <input type="number" inputMode="numeric" value={f.price} onChange={set('price')} placeholder="Optional" />
              </Field>
            </div>
          </>
        )}

        <div className="form-group">
          <h3>Who sees it first</h3>
          <Pick options={[1.2, 3, 6]} value={f.reach_km} onChange={set('reach_km')} required labels={REACH} />
          <p className="field-hint">Shows in the feed of neighbours {f.reach_km === 1.2 ? 'on your street' : `within ${f.reach_km} km`}. If they pass it on, it travels further.</p>
        </div>
        <Field label="Details (optional)">
          <textarea value={f.text} onChange={set('text')} maxLength={300} rows={2} placeholder={kind === 'drop' ? 'e.g. Straight off the tawa. Pay at the counter.' : 'e.g. Show your college ID with the code.'} />
        </Field>

        <div className="preview-label">Neighbours will see</div>
        <div className="offer-card preview">
          <div className="offer-top">
            <span className="offer-label">{kind === 'drop' ? 'Drop' : label}</span>
            <span className="offer-terms">{offerTerms(previewExtra)}</span>
          </div>
          <strong className="offer-title">{f.title || (kind === 'drop' ? 'What’s in the drop' : 'Your headline')}</strong>
          <div className="offer-foot">
            <span className="offer-shop">
              <Icon name="shop" size={14} /> {shop.name}
            </span>
            <span className="btn sm primary">{kind === 'drop' ? 'Hold 1' : 'Claim'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
