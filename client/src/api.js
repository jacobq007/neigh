const TOKEN_KEY = 'neigh.token';

// The simulator (development only) shows the app in a frame, signed in as
// whichever person is selected there. That login arrives in the address and
// is kept in memory only, so it never replaces your own.
const simToken = new URLSearchParams(window.location.search).get('sim');
export const inSim = !!simToken;

export const tokenStore = {
  get() {
    if (simToken) return simToken;
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    if (simToken) return;
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {}
  },
  clear() {
    if (simToken) return;
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {}
  },
};

// Thin fetch wrapper: JSON in/out, bearer token, readable errors.
// Pass `form` (FormData) for uploads instead of `body`.
export async function api(path, { method = 'GET', body, form, signal } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error("Can't reach neigh right now. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong.');
    err.status = res.status;
    err.code = data.code;
    if (res.status === 401 && token) window.dispatchEvent(new Event('neigh:logout'));
    throw err;
  }
  return data;
}

// Append the viewer's vantage point: a neighbourhood they're looking around
// by hand (rounded to ~100 m), or one of their own places they've chosen
// (home or work). Otherwise the server decides from where they are.
export function withCenter(path, center) {
  const sep = path.includes('?') ? '&' : '?';
  if (center?.custom) return `${path}${sep}lat=${center.lat.toFixed(3)}&lng=${center.lng.toFixed(3)}`;
  if (center?.pin) return `${path}${sep}at=${center.pin}`;
  return path;
}
