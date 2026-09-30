import { useEffect, useState } from 'react';
import { useApp } from '../app-context.jsx';
import { Icon } from './icons.jsx';
import { Segmented } from './ui.jsx';

const FRAME_KEY = 'neigh.frame';

function useMedia(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

function Clock() {
  const fmt = () => new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?[ap]m$/i, '');
  const [time, setTime] = useState(fmt);
  useEffect(() => {
    const t = setInterval(() => setTime(fmt()), 15000);
    return () => clearInterval(t);
  }, []);
  return <span className="device-time">{time}</span>;
}

const THEME_ITEMS = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'system', label: 'Auto', icon: 'auto' },
];

// On a wide screen, neigh is shown the way it's meant to be used: in a phone.
// Everything inside (sticky bars, the tab bar, sheets) is laid out against the
// frame, because the frame creates the containing block for fixed elements.
export default function DeviceFrame({ children }) {
  const { theme, setTheme, meta } = useApp();
  // Anything roomier than a phone gets the frame (a phone itself never does).
  const wide = useMedia('(min-width: 540px) and (min-height: 480px)');
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(FRAME_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const toggle = (next) => {
    setOn(next);
    try {
      localStorage.setItem(FRAME_KEY, next ? 'on' : 'off');
    } catch {}
  };

  if (!wide) return children;
  if (!on) {
    return (
      <>
        {children}
        <button className="frame-toggle" onClick={() => toggle(true)}>
          <Icon name="device" size={17} /> Phone view
        </button>
      </>
    );
  }

  return (
    <div className="device-stage">
      <div className="device">
        <div className="device-status" aria-hidden>
          <Clock />
          <span className="device-island" />
          <span className="device-icons">
            <svg width="17" height="11" viewBox="0 0 17 11">
              <rect x="0" y="7" width="3" height="4" rx="1" fill="currentColor" />
              <rect x="4.5" y="5" width="3" height="6" rx="1" fill="currentColor" />
              <rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="currentColor" />
              <rect x="13.5" y="0" width="3" height="11" rx="1" fill="currentColor" />
            </svg>
            <svg width="15" height="11" viewBox="0 0 15 11">
              <path d="M7.5 10.5 5.3 8.2a3.2 3.2 0 0 1 4.4 0z" fill="currentColor" />
              <path d="M3.2 6.1a6.1 6.1 0 0 1 8.6 0M1 3.9a9.2 9.2 0 0 1 13 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <svg width="26" height="12" viewBox="0 0 26 12">
              <rect x="0.5" y="0.5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity="0.45" />
              <rect x="2.5" y="2.5" width="16" height="7" rx="2" fill="currentColor" />
              <path d="M24.5 4v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.45" />
            </svg>
          </span>
        </div>
        <div className="device-screen">{children}</div>
        <span className="device-home" aria-hidden />
      </div>
      <div className="device-controls">
        <Segmented items={THEME_ITEMS} value={theme} onChange={setTheme} className="device-theme" />
        <button className="btn soft sm" onClick={() => toggle(false)}>
          <Icon name="expand" size={16} /> Full width
        </button>
        {/* Development only: the city simulator for testing the rules. */}
        {meta?.sim && (
          <a className="btn soft sm" href="/sim.html">
            <Icon name="around" size={16} /> Simulator
          </a>
        )}
      </div>
    </div>
  );
}

// Where the page scrolls: the phone's screen when framed, the window otherwise.
export const scroller = () => document.querySelector('.device-screen') || window;
