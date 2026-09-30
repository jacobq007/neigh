// Sell, give away or swap something, on one screen.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { CONDITION_NOTES, guessCategory, rupeesShort } from '../lib/market.js';
import { Icon } from '../components/icons.jsx';
import PhotoPicker, { Pick } from '../components/PhotoPicker.jsx';
import { Field, Segmented, Spinner, Switch } from '../components/ui.jsx';

const CATEGORIES = ['Furniture', 'Electronics', 'Appliances', 'Cycles and vehicles', 'Kids', 'Books', 'Fashion', 'Sports', 'Music', 'Home and kitchen', 'Other'];
const CONDITIONS = ['New', 'Like new', 'Good', 'Fair', 'For parts'];

export default function SellThing() {
  const { me, center, showToast } = useApp();
  const navigate = useNavigate();
  const [photos, setPhotos] = useState([]);
  const [f, setF] = useState({
    title: '',
    category: null,
    condition: null,
    flaws: '',
    mode: 'sell',
    price: '',
    negotiable: true,
    bought_year: '',
    bill: false,
    size: '',
    handover: ['pickup', 'meet'],
    drop_km: 2,
    text: '',
    show_phone: false,
  });
  const [picked, setPicked] = useState(false);
  const [similar, setSimilar] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v }));

  // File it under a sensible category from the name, until they choose one.
  useEffect(() => {
    if (picked) return;
    const guess = guessCategory(f.title);
    if (guess) setF((p) => ({ ...p, category: guess }));
  }, [f.title, picked]);

  useEffect(() => {
    if (!f.category) return setSimilar(null);
    api(withCenter(`/market/similar?category=${encodeURIComponent(f.category)}`, center))
      .then(setSimilar)
      .catch(() => setSimilar(null));
  }, [f.category, center]);

  const valid = photos.length > 0 && f.title.trim() && f.condition && (f.mode !== 'sell' || Number(f.price) > 0) && f.handover.length > 0;

  const submit = async () => {
    if (!valid || saving) return;
    const form = new FormData();
    form.set('type', 'item');
    const fields = {
      title: f.title,
      category: f.category || 'Other',
      condition: f.condition,
      flaws: f.flaws,
      mode: f.mode,
      price: f.mode === 'sell' ? f.price : '',
      negotiable: f.mode === 'sell' && f.negotiable,
      bought_year: f.bought_year,
      bill: f.bill,
      size: f.size,
      handover: JSON.stringify(f.handover),
      drop_km: f.handover.includes('drop') ? f.drop_km : '',
      text: f.text,
      show_phone: f.show_phone,
      labels: JSON.stringify(photos.map((p) => p.label)),
    };
    for (const [k, v] of Object.entries(fields)) form.set(k, typeof v === 'boolean' ? String(v) : v ?? '');
    form.set('place_id', me.place_id);
    photos.forEach((p) => form.append('photos', p.file));
    setSaving(true);
    try {
      const post = await api('/listings', { method: 'POST', form });
      showToast(f.mode === 'free' ? 'Up. Someone nearby will be glad of it.' : 'Listed.');
      navigate(`/l/${post.id}`, { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  const toggleHandover = (h) => setF((p) => ({ ...p, handover: p.handover.includes(h) ? p.handover.filter((x) => x !== h) : [...p.handover, h] }));
  const year = new Date().getFullYear();

  return (
    <div className="page flow">
      <header className="topbar compose-bar">
        <button className="text-btn" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/map?m=market&k=things'))}>
          Cancel
        </button>
        <div className="topbar-title">
          <h1>Sell or give away</h1>
        </div>
        <button className="btn primary sm pill" onClick={submit} disabled={!valid || saving}>
          {saving ? <Spinner small /> : 'Post'}
        </button>
      </header>

      <div className="flow-body">
        <PhotoPicker value={photos} onChange={setPhotos} labels={['Front', 'Side', 'Close-up', 'Flaw', 'In use', 'Bill']} max={8} hint="Show the flaws too. Neighbours trust listings that do." />

        <Field label="What is it?">
          <input value={f.title} onChange={set('title')} maxLength={90} placeholder="e.g. Study table, sheesham wood" />
        </Field>
        <div className="form-group">
          <h3>
            Filed under {f.category && !picked && <span className="dim">(our guess)</span>}
          </h3>
          <Pick
            options={CATEGORIES}
            value={f.category}
            onChange={(v) => {
              setPicked(true);
              set('category')(v);
            }}
            labels={{ 'Cycles and vehicles': 'Cycles', 'Home and kitchen': 'Home' }}
          />
        </div>

        <div className="form-group">
          <h3>Condition</h3>
          <div className="condition-pick">
            {CONDITIONS.map((c) => (
              <button type="button" key={c} className={f.condition === c ? 'on' : ''} onClick={() => set('condition')(c)}>
                {c}
              </button>
            ))}
          </div>
          {f.condition && <p className="field-hint">{CONDITION_NOTES[f.condition]}</p>}
        </div>
        <Field label="Anything wrong with it?" hint="Scratches, a missing part, a wobble. Say which photo shows it.">
          <input value={f.flaws} onChange={set('flaws')} maxLength={200} placeholder="Nothing I know of" />
        </Field>

        <div className="form-group">
          <h3>Price</h3>
          <Segmented
            value={f.mode}
            onChange={set('mode')}
            items={[
              { value: 'sell', label: 'Sell' },
              { value: 'free', label: 'Give away' },
              { value: 'swap', label: 'Swap' },
            ]}
          />
          {f.mode === 'sell' && (
            <>
              <span className="money-input">
                <span>₹</span>
                <input type="number" inputMode="numeric" value={f.price} onChange={set('price')} placeholder="0" aria-label="Price" />
              </span>
              <Switch checked={f.negotiable} onChange={set('negotiable')} label="Offers OK" />
            </>
          )}
          {f.mode === 'sell' && similar && (
            <p className="fair-hint">
              <span>
                Similar {f.category.toLowerCase()} nearby went for {rupeesShort(similar.low)}–{rupeesShort(similar.high)}.
              </span>
            </p>
          )}
          {f.mode === 'swap' && <p className="field-hint">Say what you’d swap it for in the description.</p>}
        </div>

        <div className="row-2">
          <Field label="Bought in">
            <input type="number" inputMode="numeric" min="1980" max={year} value={f.bought_year} onChange={set('bought_year')} placeholder={String(year - 2)} />
          </Field>
          <Field label="Size (optional)">
            <input value={f.size} onChange={set('size')} maxLength={40} placeholder="e.g. 120 × 60 cm" />
          </Field>
        </div>
        <Switch checked={f.bill} onChange={set('bill')} label="I have the bill" />

        <div className="form-group">
          <h3>Handover</h3>
          <div className="handover">
            {[
              ['pickup', 'Pick up from my place', null],
              ['meet', 'Meet at a public spot', 'We suggest one halfway'],
              ['drop', `I can drop it within ${f.drop_km} km`, null],
            ].map(([h, label, sub]) => (
              <button type="button" key={h} className={f.handover.includes(h) ? 'on' : ''} onClick={() => toggleHandover(h)} aria-pressed={f.handover.includes(h)}>
                <Icon name={f.handover.includes(h) ? 'check' : 'plus'} size={17} />
                <span>
                  {label}
                  {sub && <small>{sub}</small>}
                </span>
              </button>
            ))}
          </div>
          {f.handover.includes('drop') && <Pick options={[1, 2, 3, 5]} value={f.drop_km} onChange={set('drop_km')} required labels={{ 1: '1 km', 2: '2 km', 3: '3 km', 5: '5 km' }} />}
        </div>

        <Field label="Anything else? (optional)">
          <textarea value={f.text} onChange={set('text')} maxLength={600} rows={3} placeholder="Why you’re selling, what comes with it." />
        </Field>
        {me.phone && <Switch checked={f.show_phone} onChange={set('show_phone')} label="Show my number" hint="Off: people hold it here and ask questions on the listing." />}
      </div>
    </div>
  );
}
