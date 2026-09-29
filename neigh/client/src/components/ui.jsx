import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './icons.jsx';

export function Spinner({ small = false }) {
  return <span className={`spinner${small ? ' small' : ''}`} aria-label="Loading" />;
}

export function TopBar({ title, back = false, left, right, sub, transparent = false }) {
  const navigate = useNavigate();
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'));
  return (
    <header className={`topbar${transparent ? ' clear' : ''}`}>
      <div className="topbar-side">
        {back && (
          <button className="icon-btn" onClick={goBack} aria-label="Back">
            <Icon name="back" size={24} />
          </button>
        )}
        {left}
      </div>
      <div className="topbar-title">
        {typeof title === 'string' ? <h1>{title}</h1> : title}
        {sub && <div className="topbar-sub">{sub}</div>}
      </div>
      <div className="topbar-side right">{right}</div>
    </header>
  );
}

export function Empty({ icon = 'around', title, children, action }) {
  return (
    <div className="empty">
      <span className="empty-mark">
        <Icon name={icon} size={30} strokeWidth={1.6} />
      </span>
      {title && <h2>{title}</h2>}
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

// Bottom sheet. Springs up, fades the page behind, closes on Escape or a tap outside.
export function Sheet({ open, onClose, title, children, tall = false }) {
  const [closing, setClosing] = useState(false);
  const close = () => {
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      onClose();
    }, 180);
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    // Hold the page still behind the sheet (the phone screen, when framed).
    const page = document.querySelector('.device-screen') || document.body;
    const prev = page.style.overflow;
    page.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      page.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  return (
    <div className={`sheet-backdrop${closing ? ' closing' : ''}`} onClick={close}>
      <div className={`sheet${tall ? ' tall' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-grip" />
        {title && (
          <div className="sheet-head">
            <h3>{title}</h3>
            <button className="icon-btn sm" onClick={close} aria-label="Close">
              <Icon name="close" size={20} />
            </button>
          </div>
        )}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

// A thumb or underline that glides to the selected option, measured from the DOM.
function useIndicator(value, deps = []) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector(`[data-v="${CSS.escape(String(value))}"]`);
      if (el) setBox({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ...deps]);
  return [ref, box];
}

// iOS-style segmented control.
export function Segmented({ items, value, onChange, className = '' }) {
  const [ref, box] = useIndicator(value, [items.length]);
  return (
    <div className={`seg ${className}`} ref={ref} role="tablist">
      {box && <span className="seg-thumb" style={{ width: box.width, transform: `translateX(${box.left - 3}px)` }} />}
      {items.map((it) => (
        <button type="button" key={it.value} data-v={it.value} role="tab" aria-selected={value === it.value} className={value === it.value ? 'on' : ''} onClick={() => onChange(it.value)}>
          {it.icon && <Icon name={it.icon} size={15} />}
          {it.label}
        </button>
      ))}
    </div>
  );
}

// Scrollable text tabs with an underline that slides between them.
export function Tabs({ items, value, onChange, className = '' }) {
  const [ref, box] = useIndicator(value, [items.length]);
  const mounted = useRef(false);
  // Keep the chosen tab in view when it changes (not on first render, so the
  // page never jumps on load).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const track = ref.current;
    const el = track?.querySelector(`[data-v="${CSS.escape(String(value))}"]`);
    if (track && el) track.scrollTo({ left: el.offsetLeft - 16, behavior: 'smooth' });
  }, [value, ref]);
  return (
    <div className={`tabs ${className}`} role="tablist">
      <div className="tabs-track" ref={ref}>
        {items.map((it) => (
          <button type="button" key={it.value} data-v={it.value} role="tab" aria-selected={value === it.value} className={value === it.value ? 'on' : ''} onClick={() => onChange(it.value)}>
            {it.icon && <Icon name={it.icon} size={15} />}
            {it.label}
          </button>
        ))}
        {box && <span className="tabs-line" style={{ width: box.width, transform: `translateX(${box.left}px)` }} />}
      </div>
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }) {
  return (
    <label className="switch-row">
      <span className="switch-text">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Field({ label, hint, children, counter }) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {counter}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export const KINDS = {
  post: { label: 'Neigh', icon: 'wave' },
  news: { label: 'Local news', icon: 'news' },
  event: { label: 'Event', icon: 'ticket' },
  rental: { label: 'Rental', icon: 'house' },
  business: { label: 'Offer', icon: 'shop' },
};
