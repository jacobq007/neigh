const TZ = 'Asia/Kolkata';

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  if (s < 86400 * 30) return `${Math.floor(s / (86400 * 7))}w`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: TZ });
}

// "8:12 PM · 29 Sep 2026" — the full stamp on a neigh's own page.
export function fullStamp(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).toUpperCase();
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
  return `${time} · ${date}`;
}

export const monthYear = (iso) => new Date(iso).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: TZ });

const dayKey = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });

export function eventParts(iso) {
  const d = new Date(iso);
  let rel = null;
  if (dayKey(d) === dayKey(new Date())) rel = 'Today';
  else if (dayKey(d) === dayKey(new Date(Date.now() + 86400e3))) rel = 'Tomorrow';
  return {
    weekday: d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: TZ }),
    weekdayLong: d.toLocaleDateString('en-IN', { weekday: 'long', timeZone: TZ }),
    day: d.toLocaleDateString('en-IN', { day: 'numeric', timeZone: TZ }),
    month: d.toLocaleDateString('en-IN', { month: 'short', timeZone: TZ }),
    time: d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).toUpperCase(),
    rel,
    key: dayKey(d),
  };
}

export function eventWhen(iso) {
  const p = eventParts(iso);
  return `${p.rel || `${p.weekday} ${p.day} ${p.month}`} · ${p.time}`;
}

// "Every Friday", "Every other Sunday", "Every 2nd Sunday", "Every day".
export function repeatLabel(iso, repeat) {
  if (!repeat) return null;
  const p = eventParts(iso);
  if (repeat === 'daily') return 'Every day';
  if (repeat === 'weekly') return `Every ${p.weekdayLong}`;
  if (repeat === 'fortnightly') return `Every other ${p.weekdayLong}`;
  const nth = Math.ceil(Number(p.day) / 7);
  return `Every ${['1st', '2nd', '3rd', '4th', 'last'][nth - 1]} ${p.weekdayLong}`;
}

export const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

export const km = (d) => (d < 1 ? `${Math.max(100, Math.round((d * 1000) / 100) * 100)} m` : `${d.toFixed(d < 10 ? 1 : 0)} km`);

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// 1234 → "1.2k"
export const compact = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

export function distanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function nearestPlace(places, lat, lng) {
  let best = null;
  let bestD = Infinity;
  for (const p of places) {
    const d = distanceKm(lat, lng, p.lat, p.lng);
    if (d < bestD) [best, bestD] = [p, d];
  }
  return best;
}

// Neighbourhoods whose centre falls within a ring band — used to label
// "widening to 3 km · Naranpura, Ellisbridge +4" as the feed expands.
export function placesInBand(places, center, inner, outer) {
  return places
    .map((p) => ({ ...p, d: distanceKm(center.lat, center.lng, p.lat, p.lng) }))
    .filter((p) => p.d > inner && p.d <= outer)
    .sort((a, b) => a.d - b.d);
}

export function waLink(phone, text) {
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
}

// A light tap on phones that support it; silently nothing elsewhere.
export function haptic(ms = 8) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}
