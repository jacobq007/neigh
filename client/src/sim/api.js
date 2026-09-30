// Calls to the simulator's API (development server only).
export async function sim(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api/sim${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Can’t reach the server. Is it running with `npm run dev`?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || (res.status === 404 ? 'The simulator only runs on the development server (npm run dev).' : 'Something went wrong.'));
  return data;
}

export const STATES = ['home', 'work', 'visiting', 'away'];

export const kmLabel = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${Number(km.toFixed(1))} km`);

export const clockTime = (iso) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).toUpperCase();

export const initials = (name = '?') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
