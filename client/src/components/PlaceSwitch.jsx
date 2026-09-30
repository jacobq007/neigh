import { useState } from 'react';
import { useApp } from '../app-context.jsx';
import { Icon } from './icons.jsx';
import PlacePicker from './PlacePicker.jsx';

// The neighbourhood you're looking around, as a button that opens the picker.
// Shared by the bar on the home page and the Market's header.
export default function PlaceSwitch({ className = 'loc' }) {
  const { me, center, view, setView } = useApp();
  const [open, setOpen] = useState(false);

  const onPick = (v) => {
    if (!v.exact && v.place_id === me.place_id) setView(null);
    else setView({ name: v.exact ? v.label.replace(/^Near /, '') : v.label, lat: v.lat, lng: v.lng });
  };

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label={`Looking around ${center.name}. Change place`}>
        <span className="loc-dot" />
        <span className="loc-name">{center.name}</span>
        <Icon name="chevronDown" size={16} strokeWidth={2.2} />
      </button>
      <PlacePicker open={open} onClose={() => setOpen(false)} onPick={onPick} title="Look around another neighbourhood" value={view ? null : { place_id: me.place_id }} />
    </>
  );
}
