// Appearance: light (default), dark, or following the phone ("system").
// The resolved theme lives on <html data-theme="light|dark">; styles.css keys off it.
const KEY = 'neigh.theme';
export const THEMES = ['light', 'dark', 'system'];

export function getThemePref() {
  try {
    const t = localStorage.getItem(KEY);
    return THEMES.includes(t) ? t : 'light';
  } catch {
    return 'light';
  }
}

export function saveThemePref(pref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {}
}

const media = () => window.matchMedia('(prefers-color-scheme: dark)');
let unlisten = null;

export function applyTheme(pref) {
  const resolve = () => (pref === 'dark' || (pref === 'system' && media().matches) ? 'dark' : 'light');
  const set = () => {
    const theme = resolve();
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0c0c0e' : '#ffffff');
  };
  unlisten?.();
  unlisten = null;
  set();
  if (pref === 'system') {
    const mq = media();
    mq.addEventListener('change', set);
    unlisten = () => mq.removeEventListener('change', set);
  }
}
