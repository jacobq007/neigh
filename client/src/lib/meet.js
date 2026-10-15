// Shared bits for Meet: how prices, nights and payment methods read, the
// pattern covers, and a calendar file for a pass.
import { eventParts, rupees } from './format.js';

const TZ = 'Asia/Kolkata';

// "from ₹349", "Free – ₹450", "₹199", "Free"; for RSVP meetups, what you pay there.
export function priceLabel(price) {
  if (!price) return null;
  if (price.at_door !== undefined) {
    if (price.at_door) return `${rupees(price.from)} at the door`;
    return price.pay_own ? 'Pay your own' : 'Free';
  }
  if (price.free) return 'Free';
  if (price.varies) return price.from === 0 ? `Free – ${rupees(price.to)}` : `from ${rupees(price.from)}`;
  return rupees(price.from);
}

export const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).toUpperCase();

// "8:30 PM – 1:00 AM"
export const timeRange = (start, end) => (end ? `${timeOf(start)} – ${timeOf(end)}` : timeOf(start));

// "Tonight", "Tomorrow", "Sat 17 Oct"
export function dayName(iso) {
  const p = eventParts(iso);
  if (p.rel === 'Today') return Number(new Date(iso).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ })) >= 17 ? 'Tonight' : 'Today';
  return p.rel || `${p.weekday} ${p.day} ${p.month}`;
}

export const PAY_METHODS = [
  { value: 'upi_app', label: 'UPI app', note: 'GPay, PhonePe, Paytm or any UPI app' },
  { value: 'upi_id', label: 'UPI ID', note: 'Type your ID, approve it in your app' },
  { value: 'card', label: 'Debit or credit card', note: 'Visa, Mastercard, RuPay' },
  { value: 'netbanking', label: 'Netbanking', note: 'All major banks' },
];
export const methodLabel = (m) => (m === 'free' ? 'Free' : PAY_METHODS.find((x) => x.value === m)?.label || m);

// "Aangan Party Plot, Thaltej", without saying Thaltej twice.
export const venueLine = (venue, place) =>
  !venue ? place : place && !venue.toLowerCase().includes(place.toLowerCase()) ? `${venue}, ${place}` : venue;

// Directions by the venue's name, not a pin: the pin may be kept fuzzy.
export const directionsUrl = (venue, place) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([venue, place, 'Ahmedabad'].filter(Boolean).join(', '))}`;

// An organiser picks a cover pattern and colours; a poster photo replaces it.
export const PALETTES = [
  { bg: '#3b1f5c', a: '#f6c445', b: '#ff5a36', c: '#6d4a98' },
  { bg: '#0f4a3c', a: '#f6c445', b: '#9fe0c4', c: '#2a6b59' },
  { bg: '#7a2617', a: '#ffd9a8', b: '#ffb27a', c: '#9c4430' },
  { bg: '#1d2f6b', a: '#f6c445', b: '#ff8a6b', c: '#3a4f93' },
  { bg: '#1c1c20', a: '#ff5a36', b: '#f2f2f3', c: '#3a3a40' },
  { bg: '#0d4f5c', a: '#ffd166', b: '#7fd4c1', c: '#2b6f7c' },
];
export const MOTIFS = ['Mirror work', 'Rings', 'Dandiya', 'Waves'];

// The add-to-calendar file for a pass.
export function passCalendar(pass) {
  const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s = '') => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//neigh//meet//EN',
    'BEGIN:VEVENT',
    `UID:neigh-pass-${pass.code}@neigh`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(pass.starts_at)}`,
    `DTEND:${stamp(pass.night ? pass.night.ends_at : new Date(new Date(pass.starts_at).getTime() + 4 * 3600e3))}`,
    `SUMMARY:${esc(pass.event.title)}`,
    `LOCATION:${esc(venueLine(pass.event.venue, pass.event.place))}`,
    `DESCRIPTION:${esc(`${pass.pass.name} · ${pass.code}\n${window.location.origin}/passes/${pass.code}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${pass.event.title.replace(/[^\w]+/g, '-').toLowerCase()}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
