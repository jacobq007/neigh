import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Icon } from './icons.jsx';
import { useApp } from '../app-context.jsx';
import { distanceKm, km, nearestPlace } from '../lib/format.js';
import { addTiles, dropIcon } from '../lib/map.js';
import { Sheet, Spinner } from './ui.jsx';

// A location choice: a neighbourhood ({ place_id }) or an exact spot
// ({ lat, lng, exact: true }), plus a human label.
export const placeValue = (place) => ({ place_id: place.id, label: place.name, lat: place.lat, lng: place.lng, exact: false });

function PinMap({ start, onConfirm }) {
  const el = useRef(null);
  const [pt, setPt] = useState(start);
  const startRef = useRef(start);
  useEffect(() => {
    const start = startRef.current;
    const map = L.map(el.current, { zoomControl: false, fadeAnimation: false }).setView([start.lat, start.lng], 15);
    addTiles(map);
    const marker = L.marker([start.lat, start.lng], { icon: dropIcon(), draggable: true }).addTo(map);
    const move = (ll) => {
      marker.setLatLng(ll);
      setPt({ lat: ll.lat, lng: ll.lng });
    };
    map.on('click', (e) => move(e.latlng));
    marker.on('dragend', () => move(marker.getLatLng()));
    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => {
      clearTimeout(t);
      map.remove();
    };
  }, []);
  return (
    <div className="pin-map-wrap">
      <div ref={el} className="pin-map" />
      <p className="field-hint">Tap the map or drag the pin to the exact spot — handy for venues and flats.</p>
      <button className="btn primary block" onClick={() => onConfirm(pt)}>
        <Icon name="check" size={18} /> Use this spot
      </button>
    </div>
  );
}

export default function PlacePicker({ open, onClose, onPick, value, allowPin = false, allowGps = true, title = 'Choose neighbourhood' }) {
  const { meta, me, showToast } = useApp();
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('list');
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (open) {
      setQ('');
      setMode('list');
    }
  }, [open]);

  const origin = me ? { lat: me.lat, lng: me.lng } : meta.city;
  const places = useMemo(() => {
    const list = meta.places
      .map((p) => ({ ...p, d: distanceKm(origin.lat, origin.lng, p.lat, p.lng) }))
      .sort((a, b) => a.d - b.d);
    const needle = q.trim().toLowerCase();
    return needle ? list.filter((p) => p.name.toLowerCase().includes(needle)) : list;
  }, [meta.places, origin.lat, origin.lng, q]);

  const choose = (v) => {
    onPick(v);
    onClose();
  };

  const useGps = () => {
    if (!navigator.geolocation) return showToast('Your browser can’t share location. Pick from the list instead.', 'error');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const { latitude: lat, longitude: lng } = coords;
        if (distanceKm(lat, lng, meta.city.lat, meta.city.lng) > 60) {
          return showToast(`Looks like you’re outside ${meta.city.name}. Pick a neighbourhood instead.`, 'error');
        }
        const near = nearestPlace(meta.places, lat, lng);
        choose({ lat, lng, exact: true, place_id: near.id, label: `Near ${near.name}` });
      },
      () => {
        setLocating(false);
        showToast('Couldn’t get your location. Pick from the list instead.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title={mode === 'pin' ? 'Drop a pin' : title} tall>
      {mode === 'pin' ? (
        <PinMap
          start={value?.lat ? { lat: value.lat, lng: value.lng } : origin}
          onConfirm={(pt) => {
            const near = nearestPlace(meta.places, pt.lat, pt.lng);
            choose({ ...pt, exact: true, place_id: near.id, label: `Pinned near ${near.name}` });
          }}
        />
      ) : (
        <>
          <div className="search-box">
            <Icon name="search" size={18} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search neighbourhoods" aria-label="Search neighbourhoods" />
          </div>
          <div className="place-actions">
            {allowGps && (
              <button className="place-action" onClick={useGps} disabled={locating}>
                {locating ? <Spinner small /> : <Icon name="locate" size={20} />} Use my current location
              </button>
            )}
            {allowPin && (
              <button className="place-action" onClick={() => setMode('pin')}>
                <Icon name="pin" size={20} /> Drop a pin on the map
              </button>
            )}
          </div>
          <ul className="place-list">
            {places.map((p) => (
              <li key={p.id}>
                <button onClick={() => choose(placeValue(p))} className={value?.place_id === p.id && !value?.exact ? 'selected' : ''}>
                  <span className="place-name">{p.name}</span>
                  {me && <span className="place-dist">{km(p.d)}</span>}
                  {value?.place_id === p.id && !value?.exact && <Icon name="check" size={18} className="place-check" />}
                </button>
              </li>
            ))}
            {places.length === 0 && <li className="place-none">No neighbourhood called “{q}” yet.</li>}
          </ul>
        </>
      )}
    </Sheet>
  );
}

export function PlaceButton({ value, onClick, placeholder = 'Choose neighbourhood' }) {
  return (
    <button type="button" className="place-button" onClick={onClick}>
      <Icon name="pin" size={18} />
      <span>{value?.label || placeholder}</span>
      <span className="place-change">Change</span>
    </button>
  );
}
