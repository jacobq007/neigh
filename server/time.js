// Repeating meetups. Like a munch, a casual meet usually recurs: every day
// during garba season, every Friday, every other Sunday, or "every 2nd Sunday"
// of the month. Times are reasoned about in IST, where the neighbours are.
const IST_MS = 330 * 60e3;
const DAY_MS = 864e5;

export const REPEATS = ['daily', 'weekly', 'fortnightly', 'monthly'];

export function nextOccurrence(iso, repeat) {
  const t = new Date(iso).getTime();
  if (repeat === 'daily') return new Date(t + DAY_MS).toISOString();
  if (repeat === 'weekly') return new Date(t + 7 * DAY_MS).toISOString();
  if (repeat === 'fortnightly') return new Date(t + 14 * DAY_MS).toISOString();
  if (repeat === 'monthly') {
    // Same weekday in the same week of next month: the 2nd Sunday stays the 2nd Sunday.
    const ist = new Date(t + IST_MS);
    const weekday = ist.getUTCDay();
    const nth = Math.ceil(ist.getUTCDate() / 7);
    const first = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1));
    let day = 1 + ((weekday - first.getUTCDay() + 7) % 7) + (nth - 1) * 7;
    const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    if (day > daysInMonth) day -= 7; // "5th Sunday" falls back to the last one
    return new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day, ist.getUTCHours(), ist.getUTCMinutes()) - IST_MS
    ).toISOString();
  }
  return null;
}

// Check-in stays open from an hour before start until 12 hours after.
export const CHECKIN_BEFORE_MS = 3600e3;
export const CHECKIN_AFTER_MS = 12 * 3600e3;

export const checkinOpen = (startsAt, now = Date.now()) => {
  const t = new Date(startsAt).getTime();
  return now >= t - CHECKIN_BEFORE_MS && now <= t + CHECKIN_AFTER_MS;
};
