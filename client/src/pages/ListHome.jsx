// List a home in three short steps: photos, the essentials, price and visits.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { rupees } from '../lib/format.js';
import { rupeesShort } from '../lib/market.js';
import { Icon } from '../components/icons.jsx';
import PhotoPicker, { Pick, Stepper } from '../components/PhotoPicker.jsx';
import PlacePicker, { PlaceButton } from '../components/PlacePicker.jsx';
import { Field, Spinner, Switch } from '../components/ui.jsx';
import { useFairRent } from './Market.jsx';

const KINDS = ['Apartment', 'Independent house', 'PG or hostel', 'Room in a shared flat', 'Shop', 'Office'];
const SIZES = ['1 RK', '1 BHK', '2 BHK', '3 BHK', '4+ BHK'];
const FURNISHING = ['Unfurnished', 'Semi-furnished', 'Furnished'];
const FURNISHED_WITH = ['Beds', 'Wardrobes', 'AC', 'Fridge', 'Geyser', 'Washing machine', 'Sofa', 'TV', 'Modular kitchen', 'Dining table'];
const SUITS = ['Anyone', 'Family', 'Working professionals', 'Students'];
const ROOMS = ['Outside', 'Living room', 'Bedroom', 'Kitchen', 'Bathroom', 'Balcony', 'Terrace', 'View', 'Other'];
const MUST_SEE = ['Living room', 'Bedroom', 'Kitchen', 'Bathroom'];
const SLOTS = ['Weekday mornings', 'Weekday evenings', 'Saturday morning', 'Saturday evening', 'Sunday, any time'];
const needsSize = (kind) => kind === 'Apartment' || kind === 'Independent house';

function Steps({ step }) {
  return (
    <div className="steps" aria-label={`Step ${step} of 3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= step ? 'on' : ''} />
      ))}
    </div>
  );
}

function Group({ title, children, hint }) {
  return (
    <div className="form-group">
      <h3>{title}</h3>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

export default function ListHome() {
  const { me, showToast } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [photos, setPhotos] = useState([]);
  const [f, setF] = useState({
    kind: 'Apartment',
    bhk: null,
    bathrooms: 1,
    balconies: 0,
    area_sqft: '',
    floor: '',
    lift: false,
    furnishing: 'Unfurnished',
    furnished_with: [],
    ac_count: 0,
    water: '24 hours',
    water_sources: ['Corporation'],
    power: 'None',
    parking: 'Bike',
    gas: 'Cylinder',
    pets: false,
    suits: 'Anyone',
    price: '',
    negotiable: false,
    depositMonths: 2,
    deposit: '',
    maintenanceMode: 'included',
    maintenance: '',
    lock_in: '11 months',
    availableNow: true,
    availableOn: '',
    visit_slots: ['Weekday evenings', 'Sunday, any time'],
    landmark: '',
    address: '',
    show_phone: false,
    text: '',
  });
  const [place, setPlace] = useState({ place_id: me.place_id, label: me.place, lat: me.lat, lng: me.lng, exact: false });
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v }));
  const fair = useFairRent(needsSize(f.kind) ? f.bhk : null, place.place_id);

  const price = Number(f.price) || 0;
  const deposit = f.depositMonths === 'other' ? Number(f.deposit) || 0 : price * f.depositMonths;
  const covered = MUST_SEE.filter((r) => photos.some((p) => p.label === r));
  const ok1 = photos.length > 0;
  const ok2 = f.kind && (!needsSize(f.kind) || f.bhk);
  const ok3 = price >= 500 && f.visit_slots.length > 0;

  let priceNote = null;
  if (fair && price) {
    if (price < fair.low * 0.8) priceNote = { tone: 'warn', text: 'Well below what’s usual. Double-check the number.' };
    else if (price < fair.low) priceNote = { tone: 'ok', text: 'A little below the usual range. Expect plenty of interest.' };
    else if (price <= fair.high) priceNote = { tone: 'ok', text: 'In the usual range.' };
    else if (price <= fair.high * 1.2) priceNote = { tone: '', text: 'A little above the usual range.' };
    else priceNote = { tone: 'warn', text: 'Well above what similar homes go for. Expect fewer visits.' };
  }

  const back = () => {
    if (step > 1) setStep(step - 1);
    else if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/map?m=market&k=homes');
  };

  const submit = async () => {
    if (!ok1 || !ok2 || !ok3 || saving) return;
    const form = new FormData();
    form.set('type', 'rental');
    const available = f.availableNow || !f.availableOn ? 'Now' : `From ${new Date(f.availableOn).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
    const fields = {
      kind: f.kind,
      bhk: needsSize(f.kind) ? f.bhk : '',
      bathrooms: f.bathrooms,
      balconies: f.balconies,
      area_sqft: f.area_sqft,
      floor: f.floor,
      lift: f.lift,
      furnishing: f.furnishing,
      furnished_with: JSON.stringify(f.furnished_with),
      ac_count: f.furnished_with.includes('AC') ? Math.max(1, f.ac_count) : 0,
      water: f.water,
      water_sources: JSON.stringify(f.water_sources),
      power: f.power,
      parking: f.parking,
      gas: f.gas,
      pets: f.pets,
      suits: f.suits,
      price,
      negotiable: f.negotiable,
      deposit,
      maintenance: f.maintenanceMode === 'included' ? 'included' : f.maintenance,
      lock_in: f.lock_in === 'None' ? '' : f.lock_in,
      available,
      visit_slots: JSON.stringify(f.visit_slots),
      landmark: f.landmark,
      address: f.address,
      show_phone: f.show_phone,
      text: f.text,
      labels: JSON.stringify(photos.map((p) => p.label)),
    };
    for (const [k, v] of Object.entries(fields)) form.set(k, typeof v === 'boolean' ? String(v) : v ?? '');
    if (place.exact) {
      form.set('lat', place.lat);
      form.set('lng', place.lng);
    } else form.set('place_id', place.place_id);
    photos.forEach((p) => form.append('photos', p.file));
    setSaving(true);
    try {
      const post = await api('/listings', { method: 'POST', form });
      showToast('Listed. It’s up for 3 weeks.');
      navigate(`/l/${post.id}`, { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  return (
    <div className="page flow">
      <header className="topbar flow-bar">
        <div className="topbar-side">
          <button className="icon-btn" onClick={back} aria-label={step > 1 ? 'Previous step' : 'Cancel'}>
            <Icon name={step > 1 ? 'back' : 'close'} size={22} />
          </button>
        </div>
        <div className="topbar-title">
          <h1>List a home</h1>
          <div className="topbar-sub">{step} of 3</div>
        </div>
        <div className="topbar-side right" />
      </header>
      <Steps step={step} />

      {step === 1 && (
        <div className="flow-body">
          <h2 className="flow-h">Start with photos</h2>
          <p className="flow-p">Every room, in daylight, and the view from the window. Tap a photo to say which room it is.</p>
          <PhotoPicker value={photos} onChange={setPhotos} labels={ROOMS} max={12} />
          <div className="covered">
            <span className="dim">Rooms covered</span>
            {MUST_SEE.map((r) => (
              <span key={r} className={`covered-chip${covered.includes(r) ? ' on' : ''}`}>
                {covered.includes(r) && <Icon name="check" size={13} strokeWidth={2.4} />}
                {r.replace(' room', '')}
              </span>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="flow-body">
          <h2 className="flow-h">The essentials</h2>
          <Group title="What kind of place?">
            <Pick options={KINDS} value={f.kind} onChange={set('kind')} required />
          </Group>
          {needsSize(f.kind) && (
            <Group title="Size">
              <Pick options={SIZES} value={f.bhk} onChange={set('bhk')} />
            </Group>
          )}
          <div className="stepper-row">
            <span>Bathrooms</span>
            <Stepper value={f.bathrooms} onChange={set('bathrooms')} label="bathrooms" />
          </div>
          <div className="stepper-row">
            <span>Balconies</span>
            <Stepper value={f.balconies} onChange={set('balconies')} label="balconies" />
          </div>
          <div className="row-2">
            <Field label="Built-up area (sq ft)">
              <input type="number" inputMode="numeric" value={f.area_sqft} onChange={set('area_sqft')} placeholder="e.g. 1050" />
            </Field>
            <Field label="Floor">
              <input value={f.floor} onChange={set('floor')} maxLength={20} placeholder="e.g. 3 of 7" />
            </Field>
          </div>
          <Switch checked={f.lift} onChange={set('lift')} label="There’s a lift" />
          <Group title="Furnishing">
            <Pick options={FURNISHING} value={f.furnishing} onChange={set('furnishing')} required />
          </Group>
          {f.furnishing !== 'Unfurnished' && (
            <Group title="What comes with it?">
              <Pick options={FURNISHED_WITH} value={f.furnished_with} onChange={set('furnished_with')} multi />
              {f.furnished_with.includes('AC') && (
                <div className="stepper-row">
                  <span>How many ACs?</span>
                  <Stepper value={f.ac_count || 1} onChange={set('ac_count')} min={1} label="ACs" />
                </div>
              )}
            </Group>
          )}
          <h3 className="flow-sub">Living here</h3>
          <Group title="Water">
            <Pick options={['24 hours', 'Set hours']} value={f.water} onChange={set('water')} required />
            <Pick options={['Corporation', 'Borewell', 'Tanker']} value={f.water_sources} onChange={set('water_sources')} multi />
          </Group>
          <Group title="Power backup">
            <Pick options={['Full', 'Lifts only', 'None']} value={f.power} onChange={set('power')} required />
          </Group>
          <Group title="Parking">
            <Pick options={['None', 'Bike', 'Car', 'Car, covered']} value={f.parking} onChange={set('parking')} required />
          </Group>
          <Group title="Cooking gas">
            <Pick options={['Piped', 'Cylinder']} value={f.gas} onChange={set('gas')} required />
          </Group>
          <Switch checked={f.pets} onChange={set('pets')} label="Pets welcome" />
          <Group title="Who would it suit?" hint="neigh doesn’t let listings screen people by religion, caste or diet.">
            <Pick options={SUITS} value={f.suits} onChange={set('suits')} required />
          </Group>
        </div>
      )}

      {step === 3 && (
        <div className="flow-body">
          <h2 className="flow-h">Price and visits</h2>
          <Field label="Monthly rent">
            <span className="money-input">
              <span>₹</span>
              <input type="number" inputMode="numeric" value={f.price} onChange={set('price')} placeholder="e.g. 18000" autoFocus />
            </span>
          </Field>
          {fair && (
            <div className={`fair-hint ${priceNote?.tone || ''}`}>
              {priceNote && <strong>{priceNote.text}</strong>}
              <span>
                {fair.bhk ? `${fair.bhk}s` : 'Homes'} within {fair.km} km rent for {rupeesShort(fair.low)}–{rupeesShort(fair.high)}.
              </span>
            </div>
          )}
          <Switch checked={f.negotiable} onChange={set('negotiable')} label="Open to offers" />
          <Group title="Security deposit" hint={deposit ? `That’s ${rupees(deposit)}, refundable.` : null}>
            <Pick options={[1, 2, 3, 'other']} value={f.depositMonths} onChange={set('depositMonths')} required labels={{ 1: '1 month', 2: '2 months', 3: '3 months', other: 'Other' }} />
            {f.depositMonths === 'other' && <input className="inline-input" type="number" inputMode="numeric" value={f.deposit} onChange={set('deposit')} placeholder="Deposit in ₹" />}
          </Group>
          <Group title="Maintenance">
            <Pick options={['included', 'extra']} value={f.maintenanceMode} onChange={set('maintenanceMode')} required labels={{ included: 'Included', extra: 'Extra' }} />
            {f.maintenanceMode === 'extra' && <input className="inline-input" type="number" inputMode="numeric" value={f.maintenance} onChange={set('maintenance')} placeholder="₹ a month" />}
          </Group>
          <Group title="Lock-in">
            <Pick options={['None', '6 months', '11 months']} value={f.lock_in} onChange={set('lock_in')} required />
          </Group>
          <Group title="Available from">
            <Pick options={['now', 'date']} value={f.availableNow ? 'now' : 'date'} onChange={(v) => set('availableNow')(v === 'now')} required labels={{ now: 'Now', date: 'A date' }} />
            {!f.availableNow && <input className="inline-input" type="date" value={f.availableOn} onChange={set('availableOn')} />}
          </Group>
          <Group title="When can people visit?" hint="People book one of these; you say yes or no. No calls at odd hours.">
            <Pick options={SLOTS} value={f.visit_slots} onChange={set('visit_slots')} multi />
          </Group>
          <h3 className="flow-sub">Where</h3>
          <PlaceButton value={place} onClick={() => setPicker(true)} />
          <Field label="A landmark people know" hint="Shown to everyone.">
            <input value={f.landmark} onChange={set('landmark')} maxLength={80} placeholder="e.g. Behind the Navrangpura post office" />
          </Field>
          <Field label="Exact address" hint="Private. Shared only with people whose visit you accept.">
            <input value={f.address} onChange={set('address')} maxLength={160} placeholder="Flat, building, street" />
          </Field>
          <Field label="Anything else? (optional)" counter={<span className="counter">{600 - f.text.length}</span>}>
            <textarea value={f.text} onChange={set('text')} maxLength={600} rows={3} placeholder="Light, noise, neighbours, what’s nearby." />
          </Field>
          {me.phone ? (
            <Switch checked={f.show_phone} onChange={set('show_phone')} label="Show my number on the listing" hint="Off: people ask here or book a visit, and you choose when to share it." />
          ) : (
            <p className="note">
              Your number stays private. Add one in <Link to="/settings">settings</Link> if you want to share it with people whose visit you accept.
            </p>
          )}
        </div>
      )}

      <div className="flow-foot">
        {step < 3 ? (
          <button className="btn primary block lg" onClick={() => setStep(step + 1)} disabled={step === 1 ? !ok1 : !ok2}>
            Continue
          </button>
        ) : (
          <button className="btn primary block lg stacked" onClick={submit} disabled={!ok3 || saving}>
            {saving ? (
              <Spinner small />
            ) : (
              <>
                <span>List it</span>
                <small>Free, no brokerage</small>
              </>
            )}
          </button>
        )}
        <p className="flow-note">{step === 1 ? 'At least one photo. Up to 12.' : step === 3 ? 'It stays up for 3 weeks. We’ll check it’s still available before then.' : ' '}</p>
      </div>

      <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} allowPin title="Where is the place?" />
    </div>
  );
}
