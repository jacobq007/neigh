// Neighbourhoods of Ahmedabad with approximate centre points.
// Posts are tagged with the nearest one, and the feed expands outward from
// the viewer's neighbourhood in rings (see RINGS below).
export const CITY = { name: 'Ahmedabad', lat: 23.0300, lng: 72.5800 };

export const PLACES = [
  { id: 'navrangpura', name: 'Navrangpura', lat: 23.0365, lng: 72.5611 },
  { id: 'naranpura', name: 'Naranpura', lat: 23.0510, lng: 72.5530 },
  { id: 'ellisbridge', name: 'Ellisbridge', lat: 23.0225, lng: 72.5650 },
  { id: 'usmanpura', name: 'Usmanpura', lat: 23.0500, lng: 72.5700 },
  { id: 'gulbai-tekra', name: 'Gulbai Tekra', lat: 23.0330, lng: 72.5470 },
  { id: 'ambawadi', name: 'Ambawadi', lat: 23.0180, lng: 72.5470 },
  { id: 'memnagar', name: 'Memnagar', lat: 23.0490, lng: 72.5390 },
  { id: 'paldi', name: 'Paldi', lat: 23.0120, lng: 72.5620 },
  { id: 'vadaj', name: 'Vadaj', lat: 23.0640, lng: 72.5700 },
  { id: 'vastrapur', name: 'Vastrapur', lat: 23.0395, lng: 72.5290 },
  { id: 'old-city', name: 'Old City (Pols)', lat: 23.0240, lng: 72.5880 },
  { id: 'jodhpur', name: 'Jodhpur', lat: 23.0230, lng: 72.5250 },
  { id: 'satellite', name: 'Satellite', lat: 23.0300, lng: 72.5170 },
  { id: 'shahibaug', name: 'Shahibaug', lat: 23.0580, lng: 72.5950 },
  { id: 'kalupur', name: 'Kalupur', lat: 23.0300, lng: 72.6010 },
  { id: 'vasna', name: 'Vasna', lat: 22.9990, lng: 72.5480 },
  { id: 'ranip', name: 'Ranip', lat: 23.0800, lng: 72.5680 },
  { id: 'bodakdev', name: 'Bodakdev', lat: 23.0400, lng: 72.5100 },
  { id: 'sabarmati', name: 'Sabarmati', lat: 23.0780, lng: 72.5850 },
  { id: 'kankaria', name: 'Kankaria', lat: 23.0060, lng: 72.6010 },
  { id: 'prahlad-nagar', name: 'Prahlad Nagar', lat: 23.0120, lng: 72.5080 },
  { id: 'maninagar', name: 'Maninagar', lat: 22.9960, lng: 72.6030 },
  { id: 'thaltej', name: 'Thaltej', lat: 23.0500, lng: 72.5000 },
  { id: 'bapunagar', name: 'Bapunagar', lat: 23.0350, lng: 72.6300 },
  { id: 'gota', name: 'Gota', lat: 23.1010, lng: 72.5410 },
  { id: 'motera', name: 'Motera', lat: 23.0960, lng: 72.5970 },
  { id: 'science-city', name: 'Science City', lat: 23.0800, lng: 72.4950 },
  { id: 'chandkheda', name: 'Chandkheda', lat: 23.1090, lng: 72.5850 },
  { id: 'bopal', name: 'Bopal', lat: 23.0330, lng: 72.4640 },
  { id: 'naroda', name: 'Naroda', lat: 23.0700, lng: 72.6600 },
  { id: 'vastral', name: 'Vastral', lat: 23.0010, lng: 72.6620 },
  { id: 'nikol', name: 'Nikol', lat: 23.0450, lng: 72.6700 },
];

// The feed and map grow outward through these rings (km from the viewer).
// Ring 0 is "your neighbourhood"; the last ring covers the whole city.
export const RINGS = [1.2, 3, 6, 12, 30];

export const placeById = (id) => PLACES.find((p) => p.id === id);

export function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function nearestPlace(lat, lng) {
  let best = PLACES[0];
  let bestD = Infinity;
  for (const p of PLACES) {
    const d = distanceKm(lat, lng, p.lat, p.lng);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

// Nudge a point by up to `maxM` metres so pins don't stack and nobody's
// exact doorstep is published when they only chose a neighbourhood.
export function jitter(lat, lng, maxM = 350) {
  const r = (Math.sqrt(Math.random()) * maxM) / 1000;
  const t = Math.random() * 2 * Math.PI;
  return {
    lat: lat + (r * Math.cos(t)) / 111,
    lng: lng + (r * Math.sin(t)) / (111 * Math.cos((lat * Math.PI) / 180)),
  };
}

// Rough lat/lng box around a point, used to prefilter before exact distance.
export function boundingBox(lat, lng, km) {
  const dLat = km / 111;
  const dLng = km / (111 * Math.cos((lat * Math.PI) / 180));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}
