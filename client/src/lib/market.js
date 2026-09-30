// Small words and numbers for the Market and Shops, shared by cards and pages.
import { rupees } from './format.js';

// Where the Shops list keeps its filters for the session. Search writes here
// to open the list already narrowed ("Shops open now").
export const SHOP_FILTERS_KEY = 'neigh.market.shops';

// ₹22,000 → "₹22k", ₹14,500 → "₹14.5k" (for map pins and tight spots).
export function rupeesShort(n) {
  if (n == null) return '';
  if (n < 1000) return `₹${n}`;
  const k = n / 1000;
  return `₹${k >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
}

export const priceLabel = (post) => {
  if (post.type === 'item') {
    if (post.extra.mode === 'free') return 'Free';
    if (post.extra.mode === 'swap') return 'Swap';
  }
  return post.price != null ? rupees(post.price) : '';
};

export const pinLabel = (post) => {
  if (post.type === 'item' && post.extra.mode !== 'sell') return post.extra.mode === 'free' ? 'Free' : 'Swap';
  const short = rupeesShort(post.price);
  return post.type === 'rental' && post.extra.kind === 'PG or hostel' ? `${short} PG` : short;
};

// "3 of 5" → "3rd floor"; "Ground" stays.
export function floorLabel(floor) {
  if (!floor) return null;
  const m = /^(\d+)/.exec(floor);
  if (!m) return /floor/i.test(floor) ? floor : `${floor} floor`;
  const n = Number(m[1]);
  const suffix = n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th';
  return `${n}${suffix} floor`;
}

export const homeSize = (x) => x.bhk || (x.kind === 'PG or hostel' ? 'PG' : x.kind === 'Room in a shared flat' ? 'Room' : x.kind);

// One line under the price: "2 BHK · Semi-furnished · 3rd floor".
export const homeLine = (x) => [homeSize(x), x.furnishing, floorLabel(x.floor)].filter(Boolean).join(' · ');

export const thingLine = (x) => [x.condition, x.category].filter(Boolean).join(' · ');

export const CONDITION_NOTES = {
  New: 'Unused, in its box or with tags.',
  'Like new': 'Used lightly; nothing you’d notice at first glance.',
  Good: 'Used, with a few signs of it. Works as it should.',
  Fair: 'Clearly used. Works, with flaws you should know about.',
  'For parts': 'Doesn’t work as it should. Good for repair or parts.',
};

export const HANDOVER_LABEL = { pickup: 'Pick up', meet: 'Meet up', drop: 'Drops it' };

export const daysAgo = (iso) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

export const daysLeft = (iso) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5));

export const hoursLeft = (iso) => Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 3600e3));

export const OUTCOME = { rented: 'Rented', sold: 'Sold', given: 'Given away', withdrawn: 'Taken down' };

// A best guess at a category from what someone typed.
const GUESSES = [
  [/table|chair|sofa|bed|shelf|wardrobe|almirah|cupboard|desk|mattress|drawer|cabinet/i, 'Furniture'],
  [/phone|laptop|tv|television|camera|lens|speaker|headphone|monitor|tablet|ipad|keyboard|mouse|console/i, 'Electronics'],
  [/fridge|washing|mixer|grinder|microwave|oven|cooler|fan|ac\b|heater|geyser|purifier|iron/i, 'Appliances'],
  [/cycle|bicycle|bike|scooter|activa|helmet|car\b/i, 'Cycles and vehicles'],
  [/cot|pram|stroller|toy|baby|kids|crib|school bag/i, 'Kids'],
  [/book|novel|textbook|guide|comic/i, 'Books'],
  [/choli|kurta|saree|sari|dress|shirt|jacket|shoes|sandals|kediyu|lehenga|bag\b/i, 'Fashion'],
  [/bat|ball|racket|dumbbell|yoga|gym|treadmill|football|cricket|badminton/i, 'Sports'],
  [/guitar|keyboard|piano|tabla|harmonium|violin|drum|ukulele|flute/i, 'Music'],
  [/utensil|pressure cooker|kadai|plate|glass|boxes|curtain|lamp|mat|bucket|plant|pot/i, 'Home and kitchen'],
];
export function guessCategory(title) {
  return GUESSES.find(([re]) => re.test(title))?.[1] || null;
}

export const directionsUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
