import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, tokenStore } from './api.js';
import { applyTheme, getThemePref, saveThemePref } from './lib/theme.js';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const VIEW_KEY = 'neigh.view';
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

  // Where the feed and map are centred: the neighbourhood being explored, or home.
  // Keyed on coordinates so refreshing the profile doesn't reset the feed.
  const homeLat = me?.lat;
  const homeLng = me?.lng;
  const homeName = me?.place;
  const center = useMemo(() => {
    if (view) return { ...view, custom: true };
    if (homeLat != null) return { lat: homeLat, lng: homeLng, name: homeName, custom: false };
    return null;
  }, [view, homeLat, homeLng, homeName]);

  const value = { meta, me, setMe, ready, bootError, refreshMe, logout, signIn, center, view, setView, toast, showToast, theme, setTheme };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
