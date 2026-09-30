const TOKEN_KEY = 'neigh.token';

export const tokenStore = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {}
  },
  clear() {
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

// Append the viewer's current vantage point (when exploring elsewhere).
// Rounded to ~100 m: plenty for "what's nearby", and live GPS never leaves
// the phone at full precision.
export function withCenter(path, center) {
  if (!center?.custom) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}lat=${center.lat.toFixed(3)}&lng=${center.lng.toFixed(3)}`;
}
