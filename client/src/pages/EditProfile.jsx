import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { prepareImage } from '../lib/image.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import PlacePicker, { PlaceButton } from '../components/PlacePicker.jsx';
import { Field, Segmented, Spinner, Switch, TopBar } from '../components/ui.jsx';

const BIZ_CATEGORIES = ['Café', 'Restaurant', 'Home bakery', 'Grocery', 'Salon', 'Fitness', 'Tailoring', 'Repairs', 'Tuition', 'Clinic', 'Boutique', 'Services', 'Other'];

export default function EditProfile() {
  const { me, setMe, logout, showToast, theme, setTheme } = useApp();
  const navigate = useNavigate();
  const [f, setF] = useState({
    name: me.name,
    now_text: me.now_text || '',
    bio: me.bio || '',
    phone: me.phone || '',
    is_business: me.is_business,
    business_name: me.business_name || '',
    business_category: me.business_category || '',
  });
  const [place, setPlace] = useState({ place_id: me.place_id, label: me.place });
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });

  const changeAvatar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.set('image', await prepareImage(file, 600));
      setMe(await api('/me/avatar', { method: 'POST', form }));
      showToast('Photo updated.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const user = await api('/me', { method: 'PATCH', body: { ...f, place_id: place.place_id } });
      setMe(user);
      showToast('Saved.');
      navigate(`/u/${user.username}`);
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <TopBar back title="You" />
      <form className="form" onSubmit={save}>
        <button type="button" className="avatar-edit" onClick={() => fileRef.current.click()} disabled={uploading}>
          <Avatar user={me} size={84} />
          <span className="avatar-edit-badge">{uploading ? <Spinner small /> : <Icon name="photo" size={15} strokeWidth={2} />}</span>
          <span className="text-btn">Change photo</span>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={changeAvatar} />
        </button>

        <Field label="Now" hint="One line about what you’re up to. It sits at the top of your page." counter={<span className="counter">{80 - f.now_text.length}</span>}>
          <input value={f.now_text} onChange={set('now_text')} maxLength={80} placeholder="e.g. Learning garba before Navratri" />
        </Field>
        <Field label="Name">
          <input value={f.name} onChange={set('name')} maxLength={40} required />
        </Field>
        <Field label="Bio" counter={<span className="counter">{160 - f.bio.length}</span>}>
          <textarea value={f.bio} onChange={set('bio')} rows={3} maxLength={160} placeholder="What should neighbours know about you?" />
        </Field>
        <Field label="Your neighbourhood" hint="Your feed starts here and widens outward.">
          <PlaceButton value={place} onClick={() => setPicker(true)} />
        </Field>
        <Field label="WhatsApp number" hint="Only shown on your rentals and offers, so people can reach you directly.">
          <input value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="10-digit mobile number" maxLength={14} />
        </Field>

        <Switch
          checked={f.is_business}
          onChange={set('is_business')}
          label="I run a local business"
          hint="Your shop name shows on your neighs, with WhatsApp and Call on your page. Always free, no commission."
        />
        {f.is_business && (
          <>
            <Field label="Business name">
              <input value={f.business_name} onChange={set('business_name')} maxLength={60} placeholder="e.g. Priya's Oven" required />
            </Field>
            <Field label="Kind of business">
              <select value={f.business_category} onChange={set('business_category')}>
                <option value="">Choose…</option>
                {BIZ_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </>
        )}

        <Field label="Appearance">
          <Segmented
            items={[
              { value: 'light', label: 'Light', icon: 'sun' },
              { value: 'dark', label: 'Dark', icon: 'moon' },
              { value: 'system', label: 'Auto', icon: 'auto' },
            ]}
            value={theme}
            onChange={setTheme}
          />
        </Field>

        <button className="btn primary block lg" disabled={saving}>
          {saving ? <Spinner small /> : 'Save'}
        </button>
        <button type="button" className="btn ghost block danger" onClick={logout}>
          <Icon name="logout" size={18} /> Log out
        </button>
      </form>
      <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} allowGps={false} title="Your neighbourhood" />
    </div>
  );
}
