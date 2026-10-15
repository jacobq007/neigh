// Create an event that sells passes, in three short steps: the event, its
// passes, and where the money goes.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { prepareImage } from '../lib/image.js';
import { eventParts, plural, rupees } from '../lib/format.js';
import { MOTIFS, PALETTES, timeRange, venueLine } from '../lib/meet.js';
import EventCover from '../components/EventCover.jsx';
import { Icon } from '../components/icons.jsx';
import { Pick, Stepper } from '../components/PhotoPicker.jsx';
import PlacePicker, { PlaceButton } from '../components/PlacePicker.jsx';
import { Field, Spinner, Switch } from '../components/ui.jsx';

const CATEGORIES = ['Garba & dandiya', 'Music', 'Workshops', 'Food', 'Sports', 'Walks', 'Meetups', 'Other'];
const UPI_RE = /^[\w.-]{2,}@[a-z][a-z0-9]{1,}$/i;
const IST_MS = 330 * 60e3;
const BOOKING_FEE = 15;

// Ready-made passes: the common ones in a tap.
const TEMPLATES = [
  { label: 'Single', pass: { name: 'Single pass', note: 'One entry', admits: 1 } },
  { label: 'Couple', pass: { name: 'Couple pass', note: 'Two entries, come in together', admits: 2 } },
  { label: 'Group of 4', pass: { name: 'Group of 4', note: 'Four entries', admits: 4 } },
  { label: 'Season', pass: { name: 'Season pass', note: 'Every night, one person', admits: 1, season: true }, multi: true },
  { label: 'Free entry', pass: { name: 'Free pass', note: '', admits: 1, price: '0' } },
];

let keySeq = 0;
const newPass = (o = {}) => ({ key: ++keySeq, name: '', note: '', price: '', admits: 1, qty: '', season: false, ...o });

const istDate = (days = 0) => new Date(Date.now() + IST_MS + days * 864e5).toISOString().slice(0, 10);

// The nights as times: from a date, a start and end time (past midnight is
// fine), and how many nights in a row.
function nightsFrom(date, start, end, count) {
  if (!date || !start || !end) return [];
  const [y, m, d] = date.split('-').map(Number);
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const base = Date.UTC(y, m - 1, d, sh, sm) - IST_MS;
  let len = (eh * 60 + em - (sh * 60 + sm)) * 60e3;
  if (len <= 0) len += 864e5;
  return Array.from({ length: count }, (_, i) => ({
    starts_at: new Date(base + i * 864e5).toISOString(),
    ends_at: new Date(base + i * 864e5 + len).toISOString(),
  }));
}

function Steps({ step }) {
  return (
    <div className="steps" aria-label={`Step ${step} of 3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= step ? 'on' : ''} />
      ))}
    </div>
  );
}

function PassEditor({ p, index, multi, onChange, onRemove, canRemove }) {
  const set = (k) => (v) => onChange({ ...p, [k]: v?.target ? v.target.value : v });
  return (
    <div className="pass-edit">
      <div className="pass-edit-head">
        <strong>Pass {index + 1}</strong>
        {canRemove && (
          <button type="button" className="icon-btn sm" onClick={onRemove} aria-label={`Remove pass ${index + 1}`}>
            <Icon name="trash" size={17} />
          </button>
        )}
      </div>
      <Field label="Name">
        <input value={p.name} onChange={set('name')} maxLength={40} placeholder="e.g. Single pass" />
      </Field>
      <div className="row-2">
        <Field label="Price">
          <span className="money-input">
            <span>₹</span>
            <input type="number" inputMode="numeric" min="0" value={p.price} onChange={set('price')} placeholder="0 for free" />
          </span>
        </Field>
        <Field label={p.season ? 'How many in all' : 'How many a night'} hint="Leave empty for no limit">
          <input type="number" inputMode="numeric" min="1" value={p.qty} onChange={set('qty')} placeholder="No limit" />
        </Field>
      </div>
      <Field label="What it includes" hint="Shown under the name">
        <input value={p.note} onChange={set('note')} maxLength={80} placeholder="e.g. Two entries, come in together" />
      </Field>
      <div className="stepper-row">
        <span>People it lets in</span>
        <Stepper value={p.admits} onChange={set('admits')} min={1} max={20} label="people" />
      </div>
      {multi && <Switch checked={p.season} onChange={set('season')} label="Good for every night" hint="A season pass: one pass, all the nights" />}
    </div>
  );
}

export default function EventCreate() {
  const { me, showToast, refreshMe } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [f, setF] = useState({
    title: '',
    category: null,
    text: '',
    venue: '',
    cover: { motif: 0, palette: 0 },
    date: istDate(1),
    start: '19:00',
    end: '22:00',
    nights: 1,
    capacity: '',
    rules: '',
    names_required: false,
    payout_upi: me.payout_upi || '',
  });
  const [passes, setPasses] = useState([newPass({ name: 'Entry pass', note: 'One entry' })]);
  const [photo, setPhoto] = useState(null);
  const [place, setPlace] = useState({ place_id: me.place_id, label: me.place, lat: me.lat, lng: me.lng, exact: false });
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v }));

  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);
  // The motif follows the kind of event until the organiser picks one.
  const [motifPicked, setMotifPicked] = useState(false);
  useEffect(() => {
    if (motifPicked || !f.category) return;
    const motif = { 'Garba & dandiya': 0, Music: 3, Workshops: 3, Food: 1, Sports: 2, Walks: 1, Meetups: 1 }[f.category] ?? 0;
    setF((p) => ({ ...p, cover: { ...p.cover, motif } }));
  }, [f.category, motifPicked]);

  const nights = nightsFrom(f.date, f.start, f.end, f.nights);
  const multi = f.nights > 1;
  const cleanPasses = passes.map((p) => ({ ...p, season: multi && p.season }));
  const paid = cleanPasses.some((p) => Number(p.price) > 0);
  const prices = cleanPasses.map((p) => Number(p.price) || 0);

  const ok1 = f.title.trim() && f.category && f.venue.trim() && nights.length && new Date(nights[0].starts_at).getTime() > Date.now() - 3600e3;
  const ok2 = cleanPasses.length > 0 && cleanPasses.every((p) => p.name.trim() && p.price !== '' && Number(p.price) >= 0);
  const ok3 = !paid || UPI_RE.test(f.payout_upi.trim());
  const ok = [ok1, ok2, ok3][step - 1];
  const hint = [
    !f.title.trim() ? 'Give it a name.' : !f.category ? 'Pick what kind of event it is.' : !f.venue.trim() ? 'Add the venue.' : !ok1 ? 'Pick a date that’s still to come.' : '',
    !ok2 ? 'Every pass needs a name and a price (0 for free).' : '',
    !ok3 ? 'Add the UPI ID your pass money should go to.' : '',
  ][step - 1];

  const back = () => {
    if (step > 1) setStep(step - 1);
    else if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/meet?tab=hosting');
  };

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return showToast('Please choose a photo.', 'error');
    const ready = await prepareImage(file);
    setPhoto({ file: ready, url: URL.createObjectURL(ready) });
  };

  const addTemplate = (t) =>
    setPasses((list) => {
      const blank = list.length === 1 && !list[0].price && ['Entry pass', ''].includes(list[0].name);
      const next = newPass({ price: '', ...t.pass });
      return blank ? [next] : [...list, next].slice(0, 8);
    });

  const submit = async () => {
    if (!ok1 || !ok2 || !ok3 || saving) return;
    const data = {
      title: f.title,
      category: f.category,
      text: f.text,
      venue: f.venue,
      cover: f.cover,
      nights,
      capacity: f.capacity,
      passes: cleanPasses.map(({ name, note, price, admits, qty, season }) => ({ name, note, price: Number(price), admits, qty, season })),
      rules: f.rules.split('\n').map((s) => s.trim()).filter(Boolean),
      names_required: f.names_required,
      payout_upi: paid ? f.payout_upi.trim() : '',
      ...(place.exact ? { lat: place.lat, lng: place.lng } : { place_id: place.place_id }),
    };
    const form = new FormData();
    form.set('data', JSON.stringify(data));
    if (photo) form.set('image', photo.file);
    setSaving(true);
    try {
      const { id } = await api('/meet/events', { method: 'POST', form });
      refreshMe();
      showToast('Your event is live. Share the link to start selling.');
      navigate(`/e/${id}/host`, { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  const first = nights[0];
  const preview = first && eventParts(first.starts_at);

  return (
    <div className="page flow">
      <header className="topbar flow-bar">
        <div className="topbar-side">
          <button className="icon-btn" onClick={back} aria-label={step > 1 ? 'Previous step' : 'Cancel'}>
            <Icon name={step > 1 ? 'back' : 'close'} size={22} />
          </button>
        </div>
        <div className="topbar-title">
          <h1>New event</h1>
          <div className="topbar-sub">{step} of 3</div>
        </div>
        <div className="topbar-side right" />
      </header>
      <Steps step={step} />

      {step === 1 && (
        <div className="flow-body">
          <h2 className="flow-h">The event</h2>
          <Field label="Name">
            <input value={f.title} onChange={set('title')} maxLength={80} placeholder="e.g. Rangtaali Garba 2026" />
          </Field>
          <div className="form-group">
            <h3>What kind?</h3>
            <Pick options={CATEGORIES} value={f.category} onChange={set('category')} required />
          </div>
          <Field label="About it" hint="What to expect, in a few lines.">
            <textarea rows={3} value={f.text} onChange={set('text')} maxLength={600} placeholder="Live dhol and band, food stalls, a circle for kids…" />
          </Field>

          <h3 className="flow-sub">Where</h3>
          <Field label="Venue">
            <input value={f.venue} onChange={set('venue')} maxLength={120} placeholder="e.g. Aangan Party Plot, Thaltej" />
          </Field>
          <PlaceButton value={place} onClick={() => setPicker(true)} />

          <h3 className="flow-sub">When</h3>
          <div className="row-2">
            <Field label={multi ? 'First night' : 'Date'}>
              <input type="date" value={f.date} min={istDate(0)} onChange={set('date')} />
            </Field>
            <div className="stepper-row stacked">
              <span className="field-label">Nights in a row</span>
              <Stepper value={f.nights} onChange={set('nights')} min={1} max={15} label="nights" />
            </div>
          </div>
          <div className="row-2">
            <Field label="Starts">
              <input type="time" value={f.start} onChange={set('start')} />
            </Field>
            <Field label="Ends" hint={f.end <= f.start ? 'Past midnight' : null}>
              <input type="time" value={f.end} onChange={set('end')} />
            </Field>
          </div>
          <Field label="People a night can hold" hint="Everyone counts, so a couple pass takes two. Leave empty for no limit.">
            <input type="number" inputMode="numeric" min="1" value={f.capacity} onChange={set('capacity')} placeholder="e.g. 1200" />
          </Field>

          <h3 className="flow-sub">Cover</h3>
          <div className="ev-cover-pick">
            <EventCover cover={f.cover} image={photo?.url} wide className="ev-cover-pick-preview" />
            <label className="btn soft sm">
              <Icon name="photo" size={16} /> {photo ? 'Change poster' : 'Use a poster'}
              <input type="file" accept="image/*" hidden onChange={pickPhoto} />
            </label>
            {photo ? (
              <button type="button" className="btn ghost sm" onClick={() => setPhoto(null)}>
                Use a pattern instead
              </button>
            ) : (
              <>
                <div className="pick">
                  {MOTIFS.map((m, i) => (
                    <button
                      type="button"
                      key={m}
                      className={f.cover.motif === i ? 'on' : ''}
                      aria-pressed={f.cover.motif === i}
                      onClick={() => {
                        setMotifPicked(true);
                        setF((p) => ({ ...p, cover: { ...p.cover, motif: i } }));
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div className="swatches" role="radiogroup" aria-label="Colours">
                  {PALETTES.map((pal, i) => (
                    <button
                      type="button"
                      key={pal.bg}
                      role="radio"
                      aria-checked={f.cover.palette === i}
                      aria-label={`Colours ${i + 1}`}
                      className={f.cover.palette === i ? 'on' : ''}
                      style={{ background: pal.bg, color: pal.a }}
                      onClick={() => setF((p) => ({ ...p, cover: { ...p.cover, palette: i } }))}
                    >
                      <span style={{ background: pal.a }} />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="flow-body">
          <h2 className="flow-h">What can people buy?</h2>
          <p className="flow-p">
            {f.title || 'Your event'} · {plural(f.nights, 'night')}
            {f.capacity ? ` · ${Number(f.capacity).toLocaleString('en-IN')} a night` : ''}
          </p>
          <div className="pick">
            {TEMPLATES.filter((t) => !t.multi || multi).map((t) => (
              <button type="button" key={t.label} onClick={() => addTemplate(t)}>
                <Icon name="plus" size={14} /> {t.label}
              </button>
            ))}
          </div>
          {passes.map((p, i) => (
            <PassEditor
              key={p.key}
              p={p}
              index={i}
              multi={multi}
              canRemove={passes.length > 1}
              onChange={(next) => setPasses((list) => list.map((x) => (x.key === p.key ? next : x)))}
              onRemove={() => setPasses((list) => list.filter((x) => x.key !== p.key))}
            />
          ))}
          {passes.length < 8 && (
            <button type="button" className="add-pass" onClick={() => setPasses((list) => [...list, newPass()])}>
              <Icon name="plus" size={18} /> Add a pass type
            </button>
          )}

          <h3 className="flow-sub">Rules</h3>
          <Switch checked={f.names_required} onChange={set('names_required')} label="Names on every pass" hint="Buyers add names; your gate checks them. Stops resale." />
          <Field label="Good to know" hint="One per line: dress code, entry times, parking.">
            <textarea rows={3} value={f.rules} onChange={set('rules')} placeholder={'Traditional wear only\nEntry closes at 11 PM'} />
          </Field>
        </div>
      )}

      {step === 3 && (
        <div className="flow-body">
          <h2 className="flow-h">{paid ? 'Getting paid' : 'Ready to go'}</h2>
          {paid ? (
            <>
              <p className="flow-p">You keep the full price of every pass. Buyers pay a {rupees(BOOKING_FEE)} booking fee on top, shown before they pay.</p>
              <Field label="Your UPI ID for payouts" hint="Pass money goes here after each night.">
                <input value={f.payout_upi} onChange={set('payout_upi')} placeholder="name@okbank" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </Field>
              <p className="test-note">
                <Icon name="alert" size={16} />
                <span>Payments are in test mode for now. Passes are issued without money moving, so you can try everything end to end.</span>
              </p>
            </>
          ) : (
            <p className="flow-p">Every pass is free, so there’s nothing to set up for payments. People still get a pass to scan at the gate.</p>
          )}

          <h3 className="flow-sub">How it will look</h3>
          <div className="ev-row preview">
            <EventCover cover={f.cover} image={photo?.url} className="ev-row-cover" />
            <span className="ev-row-main">
              <span className="ev-row-host">{me.business_name || me.name}</span>
              <strong className="ev-row-title">{f.title}</strong>
              <span className="ev-row-line">
                {preview && `${preview.weekday} ${preview.day} ${preview.month} · ${timeRange(first.starts_at, first.ends_at)}`}
                {multi && ` · ${f.nights} nights`}
              </span>
              <span className="ev-row-line">{venueLine(f.venue, place.label)}</span>
              <span className="ev-row-foot">
                <strong>
                  {prices.every((x) => x === 0) ? 'Free' : new Set(prices).size > 1 ? `from ${rupees(Math.min(...prices))}` : rupees(prices[0])}
                </strong>
              </span>
            </span>
          </div>
          <ul className="ev-rules">
            <li>
              <Icon name="ticket" size={16} /> {plural(cleanPasses.length, 'kind of pass', 'kinds of pass')}: {cleanPasses.map((p) => p.name).join(', ')}
            </li>
            <li>
              <Icon name="expand" size={16} /> Scan passes at the gate from your dashboard, on any phone.
            </li>
          </ul>
        </div>
      )}

      <div className="flow-foot">
        {step < 3 ? (
          <button className="btn primary block lg" onClick={() => ok && setStep(step + 1)} disabled={!ok}>
            Next
          </button>
        ) : (
          <button className="btn primary block lg" onClick={submit} disabled={!ok || saving}>
            {saving ? <Spinner small /> : 'Publish and start selling'}
          </button>
        )}
        <p className="flow-note">{hint}</p>
      </div>

      <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} allowPin title="Where is it?" />
    </div>
  );
}
