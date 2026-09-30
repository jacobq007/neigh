// The clock the location, pass-on and moderation rules run on. In production
// it is simply the time. In development the simulator can move it forward
// (never back) to test waits: two minutes in a new area, 48 hours of passes,
// 60 days between home moves.
let offset = 0;

export const now = () => Date.now() + offset;
export const iso = (ms = now()) => new Date(ms).toISOString();
export const getOffset = () => offset;
export function setOffset(ms) {
  offset = Math.max(0, Number(ms) || 0);
}

const IST = { timeZone: 'Asia/Kolkata' };
// "6:42 PM" and "Wed 30 Sep, 6:42 PM", in the city's time.
export const timeLabel = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', ...IST }).toUpperCase();
export const dayTimeLabel = (ms) =>
  `${new Date(ms).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...IST })}, ${timeLabel(ms)}`;
export const dayLabel = (ms) => new Date(ms).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...IST });
