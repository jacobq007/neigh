import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { GROUP_ICONS, Icon } from '../components/icons.jsx';
import PlacePicker, { PlaceButton } from '../components/PlacePicker.jsx';
import { Field, Spinner, TopBar } from '../components/ui.jsx';

const FALLBACK_CATEGORIES = ['Music', 'Dance', 'Sports', 'Fitness', 'Food', 'Books', 'Art', 'Heritage', 'Nature', 'Parents', 'Pets', 'Tech', 'Hangouts'];

export default function GroupCreate() {
  const { me, showToast } = useApp();
  const navigate = useNavigate();
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [f, setF] = useState({ name: '', description: '', icon: 'circle', category: 'Hangouts' });
  const [place, setPlace] = useState({ place_id: me.place_id, label: me.place, lat: me.lat, lng: me.lng, exact: false });
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/groups?scope=mine')
      .then((d) => d.categories && setCategories(d.categories))
      .catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { id } = await api('/groups', { method: 'POST', body: { ...f, place_id: place.place_id } });
      showToast(`${f.name} is up. Invite some people.`);
      navigate(`/g/${id}`, { replace: true });
    } catch (err) {
      showToast(err.message, 'error');
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <TopBar back title="Start a group" />
      <form className="form" onSubmit={submit}>
        <div className="group-preview">
          <span className="group-mark lg">
            <Icon name={f.icon} size={34} strokeWidth={1.5} />
          </span>
          <strong>{f.name || 'Your group'}</strong>
          <span className="dim">
            {f.category} · {place.label}
          </span>
        </div>
        <Field label="Name">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} placeholder="e.g. Vastrapur Sunday Runners" required />
        </Field>
        <Field label="Mark">
          <div className="mark-grid">
            {GROUP_ICONS.map((name) => (
              <button type="button" key={name} className={f.icon === name ? 'on' : ''} onClick={() => setF({ ...f, icon: name })} aria-label={name}>
                <Icon name={name} size={22} strokeWidth={1.7} />
              </button>
            ))}
          </div>
        </Field>
        <Field label="Kind of group">
          <div className="pick">
            {categories.map((c) => (
              <button type="button" key={c} className={f.category === c ? 'on' : ''} onClick={() => setF({ ...f, category: c })}>
                {c}
              </button>
            ))}
          </div>
        </Field>
        <Field label="What’s it about?">
          <textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} maxLength={500} placeholder="When do you meet? Who should join?" />
        </Field>
        <Field label="Based in" hint="Neighbours nearby discover your group first.">
          <PlaceButton value={place} onClick={() => setPicker(true)} />
        </Field>
        <button className="btn primary block lg" disabled={saving || f.name.trim().length < 3}>
          {saving ? <Spinner small /> : 'Start the group'}
        </button>
      </form>
      <PlacePicker open={picker} onClose={() => setPicker(false)} onPick={setPlace} value={place} allowGps={false} />
    </div>
  );
}
