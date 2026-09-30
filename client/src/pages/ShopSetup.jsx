// Put a shop on neigh in five short steps (about three minutes), or edit it.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { prepareImage } from '../lib/image.js';
import { Icon } from '../components/icons.jsx';
import { Pick } from '../components/PhotoPicker.jsx';
import PlacePicker, { PlaceButton } from '../components/PlacePicker.jsx';
import { Field, Spinner, Switch } from '../components/ui.jsx';

const STEPS = ['The basics', 'What you sell', 'Where and when', 'How people reach and pay you', 'Photos'];
const DAYS = [
  ['mon', 'M'],
  ['tue', 'T'],
  ['wed', 'W'],
  ['thu', 'T'],
  ['fri', 'F'],
  ['sat', 'S'],
  ['sun', 'S'],
];

function Tags({ value, onChange, placeholder }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim().replace(/,$/, '');
    if (t && !value.includes(t) && value.length < 8) onChange([...value, t]);
    setText('');
  };
  return (
    <div className="tags-input">
      {value.map((t) => (
        <button type="button" key={t} className="tag-chip" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remove ${t}`}>
          {t} <Icon name="close" size={12} strokeWidth={2.4} />
        </button>
      ))}
      <input
        value={text}
        onChange={(e) => {
          // Typing a comma files what's before it as a tag.
          const parts = e.target.value.split(',');
          if (parts.length > 1) {
            const fresh = parts.slice(0, -1).map((t) => t.trim()).filter((t) => t && !value.includes(t));
            if (fresh.length) onChange([...value, ...fresh].slice(0, 8));
          }
          setText(parts.at(-1));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
        placeholder={value.length ? 'Add another' : placeholder}
        aria-label="What you sell"
      />
    </div>
  );
}

export default function ShopSetup() {
  const { me, refreshMe, showToast } = useApp();
  const navigate = useNavigate();
  const [options, setOptions] = useState(null);
  const [existing, setExisting] = useState(null);
  const [step, setStep] = useState(0);
  const [f, setF] = useState(null);
  const [items, setItems] = useState([]);
  const [place, setPlace] = useState(null);
  const [picker, setPicker] = useState(false);
  const [cover, setCover] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [saving, setSaving] = useState(false);
  const coverRef = useRef(null);
  const photosRef = useRef(null);

  useEffect(() => {
    api('/shop/mine')
      .then(({ shop, options }) => {
        setOptions(options);
        setExisting(shop);
        setF({
          name: shop?.name || me.business_name || '',
          category: shop?.category || null,
          since_year: shop?.since_year || '',
          tagline: shop?.tagline || '',
          sells: shop?.sells || [],
          price_range: shop?.price_range || null,
          address: shop?.address || '',
          open: shop?.hours?.open || '09:00',
          close: shop?.hours?.close || '21:00',
          closed: shop?.hours?.closed || [],
          whatsapp: shop ? shop.contact.whatsapp : true,
          call: shop ? shop.contact.call : true,
          phone: me.phone || '',
          payments: shop?.payments?.length ? shop.payments : ['UPI', 'Cash'],
          delivery_km: shop?.delivery_km || null,
          languages: shop?.languages?.length ? shop.languages : ['Gujarati', 'Hindi'],
          stamps: !!shop?.stamp_goal,
          stamp_goal: shop?.stamp_goal || 10,
          stamp_reward: shop?.stamp_reward || '',
        });
        setItems(shop?.items?.length ? shop.items.map((i) => ({ name: i.name, price: i.price || '' })) : [{ name: '', price: '' }]);
        setPlace(shop ? { place_id: shop.place_id, label: shop.address || shop.place, lat: shop.lat, lng: shop.lng, exact: true } : { place_id: me.place_id, label: me.place, lat: me.lat, lng: me.lng, exact: false });
        if (shop?.cover) setCover({ url: shop.cover });
      })
      .catch((err) => showToast(err.message, 'error'));
    // Fill the form once; later changes to the profile shouldn't reset it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, showToast]);

  if (!f || !options)
    return (
      <div className="page center-fill">
        <Spinner />
      </div>
    );

  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v }));
  const ok = [f.name.trim() && f.category, true, f.open && f.close, !(f.whatsapp || f.call) || /^\d{10}$/.test(f.phone.replace(/\D/g, '').slice(-10)), true];
  const last = step === STEPS.length - 1;

  const pickCover = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ready = await prepareImage(file);
    setCover({ file: ready, url: URL.createObjectURL(ready) });
  };
  const pickPhotos = async (e) => {
    const files = [...(e.target.files || [])].slice(0, 4);
    e.target.value = '';
    const ready = await Promise.all(files.map(prepareImage));
    setPhotos(ready.map((file) => ({ file, url: URL.createObjectURL(file) })));
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        name: f.name,
        category: f.category,
        since_year: f.since_year,
        tagline: f.tagline,
        sells: f.sells,
        price_range: f.price_range,
        address: f.address,
        hours: { open: f.open, close: f.close, closed: f.closed },
        contact: { whatsapp: f.whatsapp, call: f.call },
        phone: f.phone.replace(/\D/g, '').slice(-10),
        payments: f.payments,
        delivery_km: f.delivery_km,
        languages: f.languages,
        stamp_goal: f.stamps ? f.stamp_goal : null,
        stamp_reward: f.stamp_reward,
      };
      if (place.exact) Object.assign(body, { lat: place.lat, lng: place.lng });
      else body.place_id = place.place_id;
      const shop = await api('/shop/mine', { method: 'POST', body });
      await api('/shop/mine/items', { method: 'PUT', body: { items: items.filter((i) => i.name.trim()) } });
      if (cover?.file || photos.length) {
        const form = new FormData();
        if (cover?.file) form.set('cover', cover.file);
        photos.forEach((p) => form.append('photos', p.file));
        await api('/shop/mine/photos', { method: 'POST', form });
      }
      await refreshMe();
      showToast(existing ? 'Saved.' : `${shop.name} is on neigh.`);
      navigate(existing ? `/s/${shop.id}` : '/shop', { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  const back = () => (step > 0 ? setStep(step - 1) : window.history.state?.idx > 0 ? navigate(-1) : navigate('/map?m=market&k=shops'));

  return (
    <div className="page flow">
      <header className="topbar flow-bar">
        <div className="topbar-side">
          <button className="icon-btn" onClick={back} aria-label={step ? 'Previous step' : 'Cancel'}>
            <Icon name={step ? 'back' : 'close'} size={22} />
          </button>
        </div>
        <div className="topbar-title">
          <h1>{existing ? 'Edit your shop' : 'Set up your shop'}</h1>
          <div className="topbar-sub">
            {step + 1} of {STEPS.length}
          </div>
        </div>
        <div className="topbar-side right">
          {existing && !last && (
            <button className="text-btn" onClick={save} disabled={saving || !ok.every(Boolean)}>
              Save
            </button>
          )}
        </div>
      </header>
      <div className="steps" aria-hidden>
        {STEPS.map((s, i) => (
          <span key={s} className={i <= step ? 'on' : ''} />
        ))}
      </div>

      <div className="flow-body">
        <h2 className="flow-h">{STEPS[step]}</h2>

        {step === 0 && (
          <>
            <Field label="Shop name">
              <input value={f.name} onChange={set('name')} maxLength={60} placeholder="e.g. Kunal’s Chai Kitli" autoFocus />
            </Field>
            <div className="form-group">
              <h3>What kind of shop?</h3>
              <Pick options={options.categories} value={f.category} onChange={set('category')} required />
            </div>
            <div className="row-2">
              <Field label="Open since (optional)">
                <input type="number" inputMode="numeric" value={f.since_year} onChange={set('since_year')} placeholder="e.g. 2019" />
              </Field>
            </div>
            <Field label="In one line" hint="What would a regular say about you?">
              <input value={f.tagline} onChange={set('tagline')} maxLength={120} placeholder="e.g. Cutting chai and bun maska, two minutes from the university gate." />
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <Field label="What do you sell?" hint="Neighbours search by what they need, so be specific.">
              <Tags value={f.sells} onChange={set('sells')} placeholder="e.g. Sourdough, cakes, cookies" />
            </Field>
            <div className="form-group">
              <h3>Your best sellers</h3>
              <p className="field-hint">With prices. They show as your menu or price list.</p>
              {items.map((it, i) => (
                <div key={i} className="item-row">
                  <input value={it.name} onChange={(e) => setItems((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} maxLength={50} placeholder="Item" aria-label="Item name" />
                  <span className="money-input sm">
                    <span>₹</span>
                    <input type="number" inputMode="numeric" value={it.price} onChange={(e) => setItems((l) => l.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="0" aria-label="Price" />
                  </span>
                  <button type="button" className="icon-btn sm" onClick={() => setItems((l) => l.filter((_, j) => j !== i))} aria-label="Remove item">
                    <Icon name="close" size={16} />
                  </button>
                </div>
              ))}
              {items.length < 20 && (
                <button type="button" className="btn soft sm" onClick={() => setItems((l) => [...l, { name: '', price: '' }])}>
                  <Icon name="plus" size={16} /> Add an item
                </button>
              )}
            </div>
            <div className="form-group">
              <h3>Price range</h3>
              <Pick options={options.price_ranges} value={f.price_range} onChange={set('price_range')} />
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="field">
              <span className="field-label">Where you are</span>
              <PlaceButton value={place} onClick={() => setPicker(true)} />
              <span className="field-hint">Drop a pin on your door so Directions work.</span>
            </div>
            <Field label="Address">
              <input value={f.address} onChange={set('address')} maxLength={160} placeholder="e.g. Opposite the university gate, Navrangpura" />
            </Field>
            <div className="form-group">
              <h3>Open</h3>
              <div className="row-2">
                <Field label="From">
                  <input type="time" value={f.open} onChange={set('open')} />
                </Field>
                <Field label="Till">
                  <input type="time" value={f.close} onChange={set('close')} />
                </Field>
              </div>
            </div>
            <div className="form-group">
              <h3>Closed on</h3>
              <div className="day-pick">
                {DAYS.map(([d, l]) => (
                  <button type="button" key={d} className={f.closed.includes(d) ? 'on' : ''} onClick={() => set('closed')(f.closed.includes(d) ? f.closed.filter((x) => x !== d) : [...f.closed, d])} aria-pressed={f.closed.includes(d)} aria-label={d}>
                    {l}
                  </button>
                ))}
              </div>
              <p className="field-hint">Festival hours can be set later.</p>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <Switch checked={f.whatsapp} onChange={set('whatsapp')} label="WhatsApp" hint="A button on your page opens a chat with you." />
            <Switch checked={f.call} onChange={set('call')} label="Calls" />
            {(f.whatsapp || f.call) && (
              <Field label="Your shop’s number">
                <span className="phone-input">
                  <span>+91</span>
                  <input value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="98765 43210" />
                </span>
              </Field>
            )}
            <div className="form-group">
              <h3>Payments</h3>
              <Pick options={options.payments} value={f.payments} onChange={set('payments')} multi />
            </div>
            <div className="form-group">
              <h3>Delivery</h3>
              <Pick options={[0, 1, 2, 3, 5]} value={f.delivery_km || 0} onChange={(v) => set('delivery_km')(v || null)} required labels={{ 0: 'No delivery', 1: '1 km', 2: '2 km', 3: '3 km', 5: '5 km' }} />
            </div>
            <div className="form-group">
              <h3>Languages you speak</h3>
              <Pick options={options.languages} value={f.languages} onChange={set('languages')} multi />
            </div>
            <Switch checked={f.stamps} onChange={set('stamps')} label="A stamp card" hint="Regulars stamp each visit with a code at your counter. The last one is on you." />
            {f.stamps && (
              <div className="form-group">
                <h3>Stamps for a reward</h3>
                <Pick options={[6, 8, 10, 12]} value={f.stamp_goal} onChange={set('stamp_goal')} required />
                <Field label="The reward">
                  <input value={f.stamp_reward} onChange={set('stamp_reward')} maxLength={60} placeholder="e.g. A cutting chai and bun maska on us" />
                </Field>
              </div>
            )}
          </>
        )}

        {step === 4 && (
          <>
            <button type="button" className={`cover-pick${cover ? ' has' : ''}`} onClick={() => coverRef.current.click()}>
              {cover ? <img src={cover.url} alt="Shop front" /> : <Icon name="photo" size={28} />}
              <span>{cover ? 'Change the shopfront photo' : 'Your shopfront'}</span>
            </button>
            <input ref={coverRef} type="file" accept="image/*" hidden onChange={pickCover} />
            <div className="photo-grid">
              {photos.map((p) => (
                <span key={p.url} className="photo-cell">
                  <img src={p.url} alt="" />
                </span>
              ))}
              <button type="button" className="photo-cell add" onClick={() => photosRef.current.click()}>
                <Icon name="plus" size={22} />
                <span>{photos.length ? 'Replace' : 'Inside, you'}</span>
              </button>
            </div>
            <input ref={photosRef} type="file" accept="image/*" multiple hidden onChange={pickPhotos} />
            <p className="field-hint">Photos are optional, but shops with a front photo get found far more.</p>
          </>
        )}
      </div>

      <div className="flow-foot">
        {last ? (
          <button className="btn primary block lg" onClick={save} disabled={saving || !ok.every(Boolean)}>
            {saving ? <Spinner small /> : existing ? 'Save' : 'Open my shop on neigh'}
          </button>
        ) : (
          <button className="btn primary block lg" onClick={() => setStep(step + 1)} disabled={!ok[step]}>
            Continue
          </button>
        )}
        <p className="flow-note">About 3 minutes in all. Free, with no commission on sales.</p>
      </div>
      <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} allowPin title="Where is your shop?" />
    </div>
  );
}
