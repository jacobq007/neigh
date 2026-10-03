// Every kind of local business the model knows, and the kinds of area they
// sit in. All numbers are starting guesses, editable in the simulator.
//
//   per10k     how many there are for every 10,000 residents (before the area
//              and the city change it)
//   gst        share registered for GST; the rest trade without a GSTIN
//   ticket     a typical spend per visit, in rupees
//   margin     what the shop keeps from that spend
//   travel     how far people usually go for it, in km
//   appeal     how well an offer from it lands (0–1)
//   readiness  how likely its owner is to use an app like neigh (0–1)
//   food       competes with delivery apps
//   later      skilled services: off until that part of the product exists

export const CATEGORIES = [
  { key: 'tea', label: 'Tea stall', per10k: 14, gst: 0.03, ticket: 25, margin: 0.6, travel: 0.6, appeal: 0.9, readiness: 0.35, food: false },
  { key: 'coffee', label: 'Coffee and tiffin', per10k: 4, gst: 0.25, ticket: 70, margin: 0.55, travel: 1.0, appeal: 0.8, readiness: 0.45, food: true },
  { key: 'street', label: 'Street food cart', per10k: 12, gst: 0.02, ticket: 50, margin: 0.5, travel: 1.0, appeal: 0.9, readiness: 0.3, food: false },
  { key: 'restaurant', label: 'Restaurant', per10k: 6, gst: 0.7, ticket: 350, margin: 0.55, travel: 4, appeal: 0.7, readiness: 0.7, food: true },
  { key: 'cafe', label: 'Café', per10k: 2, gst: 0.8, ticket: 250, margin: 0.65, travel: 3, appeal: 0.75, readiness: 0.85, food: true },
  { key: 'sweets', label: 'Sweets and namkeen', per10k: 4, gst: 0.4, ticket: 200, margin: 0.4, travel: 2, appeal: 0.6, readiness: 0.5, food: false },
  { key: 'bakery', label: 'Bakery', per10k: 3, gst: 0.45, ticket: 150, margin: 0.5, travel: 1.5, appeal: 0.7, readiness: 0.55, food: false },
  { key: 'mess', label: 'Mess and tiffin service', per10k: 3, gst: 0.1, ticket: 90, margin: 0.35, travel: 1.5, appeal: 0.6, readiness: 0.4, food: true },
  { key: 'kirana', label: 'Kirana and grocery', per10k: 25, gst: 0.35, ticket: 300, margin: 0.15, travel: 0.6, appeal: 0.4, readiness: 0.5, food: false },
  { key: 'veg', label: 'Fruit and vegetable seller', per10k: 15, gst: 0, ticket: 120, margin: 0.25, travel: 0.5, appeal: 0.4, readiness: 0.25, food: false },
  { key: 'dairy', label: 'Milk booth', per10k: 4, gst: 0.2, ticket: 60, margin: 0.1, travel: 0.5, appeal: 0.2, readiness: 0.4, food: false },
  { key: 'flowers', label: 'Flower seller', per10k: 2, gst: 0, ticket: 40, margin: 0.5, travel: 0.5, appeal: 0.4, readiness: 0.2, food: false },
  { key: 'clothing', label: 'Clothing store', per10k: 6, gst: 0.6, ticket: 1200, margin: 0.4, travel: 5, appeal: 0.75, readiness: 0.6, food: false },
  { key: 'saree', label: 'Sarees and ethnic wear', per10k: 2, gst: 0.7, ticket: 3000, margin: 0.35, travel: 8, appeal: 0.6, readiness: 0.55, food: false },
  { key: 'boutique', label: 'Boutique', per10k: 1.5, gst: 0.5, ticket: 2500, margin: 0.5, travel: 6, appeal: 0.7, readiness: 0.7, food: false },
  { key: 'tailor', label: 'Tailor', per10k: 6, gst: 0.05, ticket: 400, margin: 0.6, travel: 2, appeal: 0.7, readiness: 0.35, food: false },
  { key: 'footwear', label: 'Footwear', per10k: 2, gst: 0.6, ticket: 900, margin: 0.4, travel: 4, appeal: 0.6, readiness: 0.6, food: false },
  { key: 'jewellery', label: 'Jewellery', per10k: 1.5, gst: 0.95, ticket: 15000, margin: 0.12, travel: 8, appeal: 0.4, readiness: 0.6, food: false },
  { key: 'salon', label: 'Salon and barber', per10k: 8, gst: 0.15, ticket: 200, margin: 0.6, travel: 1.5, appeal: 0.8, readiness: 0.5, food: false },
  { key: 'beauty', label: 'Beauty parlour', per10k: 4, gst: 0.2, ticket: 600, margin: 0.6, travel: 2, appeal: 0.85, readiness: 0.55, food: false },
  { key: 'gym', label: 'Gym', per10k: 1.5, gst: 0.7, ticket: 1500, margin: 0.7, travel: 2.5, appeal: 0.8, readiness: 0.8, food: false },
  { key: 'studio', label: 'Yoga and dance studio', per10k: 1, gst: 0.4, ticket: 1200, margin: 0.7, travel: 3, appeal: 0.85, readiness: 0.75, food: false },
  { key: 'tuition', label: 'Tuition and coaching', per10k: 5, gst: 0.3, ticket: 2000, margin: 0.7, travel: 3, appeal: 0.6, readiness: 0.6, food: false },
  { key: 'pharmacy', label: 'Pharmacy', per10k: 4, gst: 0.95, ticket: 350, margin: 0.2, travel: 1, appeal: 0.3, readiness: 0.6, food: false },
  { key: 'clinic', label: 'Clinic and dentist', per10k: 3, gst: 0.6, ticket: 500, margin: 0.7, travel: 3, appeal: 0.3, readiness: 0.5, food: false },
  { key: 'mobile', label: 'Mobile and electronics repair', per10k: 3, gst: 0.25, ticket: 500, margin: 0.5, travel: 2, appeal: 0.6, readiness: 0.6, food: false },
  { key: 'mechanic', label: 'Cycle and bike repair', per10k: 3, gst: 0.05, ticket: 300, margin: 0.5, travel: 1.5, appeal: 0.5, readiness: 0.35, food: false },
  { key: 'laundry', label: 'Laundry and ironing', per10k: 5, gst: 0.05, ticket: 150, margin: 0.6, travel: 0.8, appeal: 0.5, readiness: 0.3, food: false },
  { key: 'hardware', label: 'Hardware and paint', per10k: 2, gst: 0.6, ticket: 800, margin: 0.25, travel: 3, appeal: 0.3, readiness: 0.45, food: false },
  { key: 'stationery', label: 'Stationery and xerox', per10k: 3, gst: 0.2, ticket: 80, margin: 0.4, travel: 1, appeal: 0.4, readiness: 0.4, food: false },
  { key: 'pets', label: 'Pet shop and grooming', per10k: 0.7, gst: 0.5, ticket: 700, margin: 0.45, travel: 4, appeal: 0.7, readiness: 0.7, food: false },
  { key: 'services', label: 'Plumber and electrician', per10k: 4, gst: 0.05, ticket: 500, margin: 0.7, travel: 3, appeal: 0.5, readiness: 0.4, food: false, later: true },
];

// Kinds of neighbourhood. residents: thousands living there. spend: how far
// above or below the city's usual spend. digital: how ready people and shops
// are to use an app. mix: more or fewer of a kind of business than usual.
export const AREA_TYPES = {
  market: { label: 'Old market', residents: 90, spend: 0.9, digital: 0.6, mix: { tea: 1.6, street: 1.6, kirana: 1.3, clothing: 1.8, saree: 2.0, jewellery: 2.2, footwear: 1.6, hardware: 2.0, sweets: 1.5, cafe: 0.4, gym: 0.4, studio: 0.4, boutique: 0.6, pets: 0.4 } },
  commercial: { label: 'High street', residents: 55, spend: 1.1, digital: 1.0, mix: { restaurant: 1.6, cafe: 1.6, clothing: 1.5, boutique: 1.4, footwear: 1.4, salon: 1.2, mobile: 1.5, pharmacy: 1.2, beauty: 1.2 } },
  student: { label: 'Students and colleges', residents: 60, spend: 0.7, digital: 1.4, mix: { tea: 1.5, street: 1.5, mess: 2.5, stationery: 2.5, mobile: 1.5, cafe: 1.3, tuition: 2.0, laundry: 1.5, gym: 1.2, jewellery: 0.4 } },
  it: { label: 'Offices and IT', residents: 70, spend: 1.4, digital: 1.6, mix: { cafe: 2.5, gym: 2.2, studio: 1.8, restaurant: 1.5, mess: 1.5, laundry: 1.6, salon: 1.3, pets: 1.8, coffee: 1.4, kirana: 0.9, tailor: 0.6, hardware: 0.5, veg: 0.8 } },
  upscale: { label: 'Well-off homes', residents: 45, spend: 1.6, digital: 1.3, mix: { cafe: 2.0, gym: 1.8, studio: 1.8, boutique: 2.2, beauty: 1.6, bakery: 1.4, pets: 2.2, clinic: 1.4, restaurant: 1.3, tea: 0.6, street: 0.6, veg: 0.8, mechanic: 0.6 } },
  middle: { label: 'Family homes', residents: 75, spend: 1.0, digital: 1.0, mix: { kirana: 1.2, tailor: 1.3, tuition: 1.4, dairy: 1.2, veg: 1.2 } },
  working: { label: 'Working neighbourhood', residents: 85, spend: 0.65, digital: 0.6, mix: { tea: 1.5, street: 1.3, kirana: 1.1, mechanic: 2.0, mobile: 1.2, laundry: 1.2, cafe: 0.2, gym: 0.5, boutique: 0.2, jewellery: 0.6, studio: 0.3, pets: 0.3 } },
  suburb: { label: 'Outer suburb', residents: 50, spend: 0.9, digital: 0.9, mix: { hardware: 1.4, restaurant: 0.8, kirana: 1.0, clothing: 0.8 } },
};

// Kinds of business that post often enough for Shop Plus to make sense.
export const FREQUENT = new Set(['restaurant', 'cafe', 'bakery', 'sweets', 'salon', 'beauty', 'gym', 'studio', 'coffee', 'clothing', 'boutique']);
