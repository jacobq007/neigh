import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, inSim, tokenStore } from './api.js';
import { applyTheme, getThemePref, saveThemePref } from './lib/theme.js';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const VIEW_KEY = 'neigh.view';
const FOLLOW_KEY = 'neigh.follow';
const readView = () => {
  try {
    return JSON.parse(sessionStorage.getItem(VIEW_KEY)) || null;
  } catch {
    return null;
  }
};

export function AppProvider({ children }) {
  const [meta, setMeta] = useState(null);
  const [me, setMe] = useState(null);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState(null);
  // Exploring another neighbourhood without moving home: { name, lat, lng }.
  const [view, setViewState] = useState(readView);
  // New rules: which of their places the feed is on. 'auto' follows where
  // they are; 'home' and 'work' are them choosing one of their own places.
  const [where, setWhere] = useState('auto');
  // Bumped when something outside this screen changed what should be shown
  // (the simulator moved someone, or the rules changed).
  const [tick, setTick] = useState(0);
  const [follow, setFollowState] = useState(() => {
    try {
      return localStorage.getItem(FOLLOW_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState(null);
  const toastTimer = useRef();
  const [theme, setThemeState] = useState(getThemePref);

  useEffect(() => applyTheme(theme), [theme]);
  const setTheme = useCallback((t) => {
    setThemeState(t);
    saveThemePref(t);
  }, []);

  const showToast = useCallback((message, tone = 'default') => {
    clearTimeout(toastTimer.current);
    setToast({ message, tone, key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshMe = useCallback(async () => {
    const user = await api('/me');
    setMe(user);
    return user;
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setMe(null);
    setViewState(null);
    try {
      sessionStorage.removeItem(VIEW_KEY);
      // Market filters belong to whoever set them.
      for (const k of Object.keys(sessionStorage)) if (k.startsWith('neigh.market')) sessionStorage.removeItem(k);
    } catch {}
  }, []);

  const signIn = useCallback(({ token, user }) => {
    tokenStore.set(token);
    setMe(user);
  }, []);

  const setFollow = useCallback((on) => {
    setFollowState(on);
    try {
      localStorage.setItem(FOLLOW_KEY, on ? '1' : '0');
    } catch {}
  }, []);

  const setView = useCallback((v) => {
    setViewState(v);
    try {
      if (v) sessionStorage.setItem(VIEW_KEY, JSON.stringify(v));
      else sessionStorage.removeItem(VIEW_KEY);
    } catch {}
  }, []);

  useEffect(() => {
    const boot = async () => {
      try {
        setMeta(await api('/meta'));
        if (tokenStore.get()) await refreshMe().catch(() => tokenStore.clear());
        setBootError(null);
      } catch (err) {
        setBootError(err.message);
      } finally {
        setReady(true);
      }
    };
    boot();
    const onLogout = () => logout();
    window.addEventListener('neigh:logout', onLogout);
    return () => window.removeEventListener('neigh:logout', onLogout);
  }, [refreshMe, logout]);

  // Inside the simulator: it tells us when it has moved someone, changed
  // the rules or the clock, and we load everything again.
  useEffect(() => {
    if (!inSim) return;
    const onMessage = async (e) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'neigh:sync') return;
      try {
        setMeta(await api('/meta'));
        await refreshMe();
      } catch {}
      setWhere('auto');
      setTick((t) => t + 1);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [refreshMe]);

  // New rules, and only if they've asked for it: while the app is open, tell
  // the server roughly where the phone is every few minutes, so the feed can
  // follow them to another neighbourhood. Rounded to about 100 m here, on
  // the phone. (In the simulator, the simulator supplies the readings.)
  const model = meta?.rules?.model;
  const every = meta?.rules?.reading_every_min || 3;
  const signedIn = !!me;
  useEffect(() => {
    if (inSim || model !== 'new' || !follow || !signedIn || !navigator.geolocation) return;
    let stopped = false;
    const read = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.geolocation.getCurrentPosition(
        async ({ coords }) => {
          if (stopped) return;
          try {
            const out = await api('/presence', {
              method: 'POST',
              body: { lat: Number(coords.latitude.toFixed(3)), lng: Number(coords.longitude.toFixed(3)), accuracy: Math.round(coords.accuracy) },
            });
            setMe(out.me);
          } catch {}
        },
        () => {},
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    };
    read();
    const timer = setInterval(read, every * 60e3);
    document.addEventListener('visibilitychange', read);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [model, follow, every, signedIn]);

  // Where the feed and map are centred: the neighbourhood being explored, or home.
  // Keyed on coordinates so refreshing the profile doesn't reset the feed.
  const homeLat = me?.lat;
  const homeLng = me?.lng;
  const homeName = me?.place;
  // New rules: the neighbourhood they're visiting (from the app's location
  // readings), or their work or study place.
  const here = me?.presence;
  const hereKind = here?.kind;
  const hereLat = here?.lat;
  const hereLng = here?.lng;
  const hereName = here?.place;
  const workLat = me?.work?.lat;
  const workLng = me?.work?.lng;
  const workName = me?.work?.place;
  const center = useMemo(() => {
    if (view) return { ...view, custom: true, kind: 'peek' };
    if (homeLat == null) return null;
    const home = { lat: homeLat, lng: homeLng, name: homeName, custom: false, kind: 'home' };
    if (model !== 'new') return home;
    const work = workLat != null ? { lat: workLat, lng: workLng, name: workName, custom: false, kind: 'work' } : null;
    if (where === 'home') return { ...home, pin: 'home' };
    if (where === 'work' && work) return { ...work, pin: 'work' };
    if (hereKind === 'visiting' && hereLat != null) return { lat: hereLat, lng: hereLng, name: hereName, custom: false, kind: 'visiting' };
    if (hereKind === 'work' && work) return work;
    return home;
  }, [view, where, model, homeLat, homeLng, homeName, hereKind, hereLat, hereLng, hereName, workLat, workLng, workName]);

  const value = {
    meta, me, setMe, ready, bootError, refreshMe, logout, signIn, center, view, setView, toast, showToast, theme, setTheme,
    where, setWhere, tick, follow, setFollow, isNew: model === 'new',
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
