import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app-context.jsx';
import { prepareImage } from '../lib/image.js';
import { Icon } from './icons.jsx';
import { Sheet } from './ui.jsx';

// Photos for a listing, in order, each optionally tagged (the room, or a flaw).
// value: [{ file, url, label }]
export default function PhotoPicker({ value, onChange, max = 12, labels = [], hint }) {
  const { showToast } = useApp();
  const input = useRef(null);
  const [editing, setEditing] = useState(null);
  const urls = useRef(new Set());

  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const add = async (e) => {
    const files = [...(e.target.files || [])].filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    if (!files.length) return;
    const room = max - value.length;
    if (files.length > room) showToast(`Up to ${max} photos. Added the first ${room}.`);
    const ready = await Promise.all(files.slice(0, room).map(prepareImage));
    const added = ready.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { file, url, label: null };
    });
    onChange([...value, ...added]);
  };
  const update = (i, patch) => onChange(value.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const remove = (i) => {
    onChange(value.filter((_, j) => j !== i));
    setEditing(null);
  };
  const cover = (i) => {
    const next = [...value];
    const [p] = next.splice(i, 1);
    onChange([p, ...next]);
    setEditing(null);
  };
  const current = editing != null ? value[editing] : null;

  return (
    <div className="photo-picker">
      <div className="photo-grid">
        {value.map((p, i) => (
          <button type="button" key={p.url} className={`photo-cell${i === 0 ? ' cover' : ''}`} onClick={() => setEditing(i)}>
            <img src={p.url} alt={p.label || `Photo ${i + 1}`} />
            {i === 0 && <span className="photo-cover-tag">Cover</span>}
            <span className={`photo-label${p.label ? '' : ' empty'}`}>{p.label || (labels.length ? 'Tag' : 'Edit')}</span>
          </button>
        ))}
        {value.length < max && (
          <button type="button" className="photo-cell add" onClick={() => input.current.click()}>
            <Icon name="plus" size={22} />
            <span>{value.length ? 'Add' : 'Add photos'}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={add} />
      {hint && <p className="field-hint">{hint}</p>}

      <Sheet open={!!current} onClose={() => setEditing(null)} title={`Photo ${editing + 1}`}>
        {current && (
          <div className="photo-edit">
            <img src={current.url} alt="" />
            {labels.length > 0 && (
              <div className="pick">
                {labels.map((l) => (
                  <button type="button" key={l} className={current.label === l ? 'on' : ''} onClick={() => update(editing, { label: current.label === l ? null : l })}>
                    {l}
                  </button>
                ))}
              </div>
            )}
            <div className="photo-edit-acts">
              {editing > 0 && (
                <button type="button" className="btn soft" onClick={() => cover(editing)}>
                  Make it the cover
                </button>
              )}
              <button type="button" className="btn ghost danger" onClick={() => remove(editing)}>
                <Icon name="trash" size={17} /> Remove
              </button>
              <button type="button" className="btn primary" onClick={() => setEditing(null)}>
                Done
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 9, label }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer ${label}`}>
        <Icon name="minus" size={16} />
      </button>
      <strong>{value}</strong>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${label}`}>
        <Icon name="plus" size={16} />
      </button>
    </span>
  );
}

// Single choice (tap again to clear, unless required) or several.
export function Pick({ options, value, onChange, multi = false, required = false, labels = {} }) {
  const on = (o) => (multi ? value.includes(o) : value === o);
  const tap = (o) => {
    if (multi) onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
    else onChange(value === o && !required ? null : o);
  };
  return (
    <div className="pick">
      {options.map((o) => (
        <button type="button" key={o} className={on(o) ? 'on' : ''} onClick={() => tap(o)} aria-pressed={on(o)}>
          {labels[o] || o}
        </button>
      ))}
    </div>
  );
}
