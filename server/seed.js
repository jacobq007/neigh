// Sample neighbours, neighs, groups and meetups across Ahmedabad, centred on
// Navrangpura so the expanding feed has something in every ring.
//
//   npm run seed        wipe the database and reseed
//
// Every sample account uses the password below. The one-tap demo login on the
// welcome screen signs in as @aarav (Navrangpura).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { db, tx, UPLOAD_DIR } from './db.js';
import { hashPassword, makeInviteCode } from './auth.js';
import { jitter, placeById } from './places.js';
import { sampleArt } from './sample-art.js';
import { passCode } from './tickets.js';
import './rules.js'; // makes sure the settings table exists

export const SAMPLE_PASSWORD = 'neighbour123';

const USERS = [
  { username: 'neighteam', name: 'Neigh Team', place: 'navrangpura', admin: true, bio: 'We build neigh. Tell us what would make your street better.', now: ['Setting up this month’s newcomers’ chai meet', 30] },
  { username: 'aarav', name: 'Aarav Shah', place: 'navrangpura', by: 'neighteam', bio: 'Navrangpura born and raised. Chai, cricket, CG Road walks.', now: ['Looking after a very good Labrador until his family turns up', 1.5] },
  { username: 'kunalchai', name: 'Kunal Mehta', place: 'navrangpura', by: 'neighteam', phone: '9000000011', biz: ["Kunal's Chai Kitli", 'Café'], bio: 'Cutting chai and bun maska since 2019. Two minutes from the university gate.', now: ['Chai’s on. Bun maska at 6.', 3] },
  { username: 'meera.d', name: 'Meera Desai', place: 'naranpura', by: 'neighteam', bio: 'I post civic updates so you don’t have to hunt for them.', now: ['Chasing the corporation about the Naranpura road', 6] },
  { username: 'zoya.walks', name: 'Zoya Qureshi', place: 'old-city', by: 'neighteam', bio: 'Pol heritage walks every Sunday. Ask me about any old door in the city.', now: ['Mapping secret doors in Khadia', 25] },
  { username: 'ananya.runs', name: 'Ananya Iyer', place: 'satellite', by: 'neighteam', bio: 'Runner. Plant hoarder. Satellite.', now: ['Training for the Sunday 10K', 20] },
  { username: 'riya.sings', name: 'Riya Patel', place: 'navrangpura', by: 'aarav', bio: 'Singer-songwriter. I host the Friday open mic at the kitli.', now: ['Writing a new song for Friday', 9] },
  { username: 'dhruv.p', name: 'Dhruv Pandya', place: 'navrangpura', by: 'aarav', bio: 'Society secretary at Shanti Kunj. Garba above all else.', now: ['Garba practice every evening till Navratri', 26] },
  { username: 'jay.c', name: 'Jay Chauhan', place: 'memnagar', by: 'aarav', bio: 'Engineering student. Hunting for a room near the university.', now: ['Room hunting near the university', 44] },
  { username: 'priyasoven', name: 'Priya Soni', place: 'usmanpura', by: 'kunalchai', phone: '9000000055', biz: ["Priya's Oven", 'Home bakery'], bio: 'Sourdough, cakes and cookies from my home kitchen in Usmanpura.', now: ['Taking Saturday sourdough orders till Thursday', 22] },
  { username: 'tanvi.m', name: 'Tanvi Modi', place: 'thaltej', by: 'kunalchai', phone: '9000000077', biz: ['Kitli & Co. Café', 'Café'], bio: 'Chai meets cold brew. New in Thaltej.' },
  { username: 'harsh_t', name: 'Harsh Trivedi', place: 'ellisbridge', by: 'meera.d', phone: '9000000022', bio: 'I rent out a few flats. Direct deals only, no brokers, ever.' },
  { username: 'rohan.cricket', name: 'Rohan Vyas', place: 'chandkheda', by: 'meera.d', bio: 'Sunday cricket captain. Always short of a wicketkeeper.', now: ['Still short of a wicketkeeper', 24] },
  { username: 'polproject', name: 'Devansh Joshi', place: 'vastrapur', by: 'riya.sings', bio: 'Bass for The Pol Project. Indie music from Amdavad.', now: ['Looking for a drummer', 5] },
  { username: 'farhan.clicks', name: 'Farhan Sheikh', place: 'paldi', by: 'zoya.walks', bio: 'Street photographer. Amdavad, one frame at a time.' },
  { username: 'parmarcycles', name: 'Bhavesh Parmar', place: 'maninagar', by: 'zoya.walks', phone: '9000000033', biz: ['Parmar Cycle Works', 'Repairs'], bio: 'Cycle repairs and servicing in Maninagar since 1998.' },
  { username: 'imran.tailor', name: 'Imran Pathan', place: 'kalupur', by: 'zoya.walks', phone: '9000000088', biz: ['Pathan Tailors', 'Tailoring'], bio: 'Third-generation tailor. Chaniya cholis, kediyu, alterations.', now: ['Booked till Navratri, a few slots left', 18] },
  { username: 'nisha.yoga', name: 'Nisha Rana', place: 'bodakdev', by: 'ananya.runs', phone: '9000000044', biz: ['Sunrise Yoga Studio', 'Fitness'], bio: 'Small-batch yoga in Bodakdev. First class is on me.' },
  { username: 'sneha.b', name: 'Sneha Bhatt', place: 'prahlad-nagar', by: 'ananya.runs', bio: 'I host board game nights. Catan champion, self-declared.' },
  { username: 'kavya.homes', name: 'Kavya Nair', place: 'bopal', by: 'harsh_t', phone: '9000000066', bio: 'I run a small girls’ PG in Bopal. Safe, homely food.' },
  { username: 'hetal.v', name: 'Hetal Vora', place: 'nikol', by: 'rohan.cricket', bio: 'Mother of two, Nikol. Always looking for good tutors and weekend plans.', now: ['Looking for a Class 6 tutor', 20] },
  // An owner who signed up with just a phone number to list a flat: no key, Market only.
  { username: 'ramesh.patel', name: 'Ramesh Patel', place: 'naranpura', phone: '9000000099', access: 'lister', bio: '' },
];

const GROUPS = [
  { key: 'newhere', name: 'New in Amdavad', icon: 'cup', category: 'Hangouts', place: 'navrangpura', by: 'neighteam', desc: 'For anyone who just moved here. A monthly chai meet, no agenda, no pressure. Come once and you’ll know five neighbours.', members: ['aarav', 'jay.c', 'kunalchai', 'priyasoven', 'dhruv.p'] },
  { key: 'walkers', name: 'Navrangpura Morning Walkers', icon: 'footsteps', category: 'Fitness', place: 'navrangpura', by: 'dhruv.p', desc: '6:15 AM every day from the stadium gate. Any pace, chai after.', members: ['aarav', 'kunalchai', 'meera.d', 'riya.sings', 'priyasoven'] },
  { key: 'garba', name: 'Navratri Garba Practice', icon: 'dandiya', category: 'Dance', place: 'navrangpura', by: 'dhruv.p', desc: 'Evening practice at the Shanti Kunj ground till Navratri. Beginners very welcome.', members: ['aarav', 'riya.sings', 'jay.c', 'meera.d', 'priyasoven', 'tanvi.m', 'sneha.b'] },
  { key: 'books', name: 'Books & Chai Club', icon: 'book', category: 'Books', place: 'navrangpura', by: 'kunalchai', desc: 'One Sunday a month at the kitli. Bring whatever you’re reading, in any language.', members: ['aarav', 'riya.sings', 'meera.d', 'zoya.walks', 'jay.c'] },
  { key: 'indie', name: 'Amdavad Indie Music', icon: 'music', category: 'Music', place: 'vastrapur', by: 'polproject', desc: 'Musicians and people who love live music. Gigs, jams, open mics, gear swaps.', members: ['riya.sings', 'aarav', 'farhan.clicks', 'sneha.b', 'tanvi.m', 'jay.c'] },
  { key: 'heritage', name: 'Pol Heritage Walkers', icon: 'columns', category: 'Heritage', place: 'old-city', by: 'zoya.walks', desc: 'Early-morning walks through the pols of the old city. Stories, stepwells and snacks.', members: ['farhan.clicks', 'imran.tailor', 'meera.d', 'aarav', 'ananya.runs'] },
  { key: 'photo', name: 'Amdavad Street Photographers', icon: 'camera', category: 'Art', place: 'paldi', by: 'farhan.clicks', desc: 'Photo walks, critiques and the occasional exhibition. Phones count as cameras.', members: ['zoya.walks', 'polproject', 'ananya.runs'] },
  { key: 'plants', name: 'Plant Parents Amdavad', icon: 'leaf', category: 'Nature', place: 'satellite', by: 'ananya.runs', desc: 'Cuttings, swaps, and “why is my money plant yellow” questions.', members: ['nisha.yoga', 'sneha.b', 'priyasoven', 'hetal.v'] },
  { key: 'boardgames', name: 'Board Game Nights', icon: 'dice', category: 'Hangouts', place: 'prahlad-nagar', by: 'sneha.b', desc: 'Weekly games in Prahlad Nagar. Newcomers get the rules explained twice.', members: ['ananya.runs', 'jay.c', 'tanvi.m', 'polproject'] },
  { key: 'cricket', name: 'Sunday Cricket – Chandkheda', icon: 'bat', category: 'Sports', place: 'chandkheda', by: 'rohan.cricket', desc: 'Tennis-ball cricket every Sunday at 7 AM. We always need players.', members: ['hetal.v', 'jay.c'] },
];

// Times: hours ago for when something was posted; IST wall-clock for meetups.
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const IST_MIN = 330;
function istDay(days, hh, mm = 0) {
  const ist = new Date(Date.now() + IST_MIN * 60e3);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + days, hh, mm) - IST_MIN * 60e3).toISOString();
}
function nextDow(dow, hh, mm = 0) {
  const ist = new Date(Date.now() + IST_MIN * 60e3);
  const days = (dow - ist.getUTCDay() + 7) % 7 || 7;
  return istDay(days, hh, mm);
}
const daysBefore = (iso, d) => new Date(new Date(iso).getTime() - d * 864e5).toISOString();

// A casual meet in the munch tradition: public place, pay your own, first-timers welcome.
const meet = (o) => ({ style: 'meet', pay_own: true, first_timers: true, ...o });

// Market listings carry the full spec sheet; these are the usual defaults.
const home = (o) => ({
  bathrooms: 1, balconies: 0, area_sqft: null, floor: null, lift: false, furnishing: 'Unfurnished', furnished_with: [], ac_count: null,
  water: '24 hours', water_sources: ['Corporation'], power: 'None', parking: 'Bike', gas: 'Cylinder', pets: false, suits: 'Anyone',
  deposit: null, maintenance: null, lock_in: null, available: 'Now', negotiable: false,
  visit_slots: ['Weekday evenings', 'Sunday, any time'], landmark: null, address: null, show_phone: false, ...o,
});
const thing = (o) => ({
  condition: 'Good', flaws: null, mode: 'sell', negotiable: false, bought_year: null, bill: false, size: null,
  handover: ['pickup', 'meet'], drop_km: null, show_phone: false, ...o,
});

const POSTS = [
  // ── Navrangpura ─────────────────────────────────────────────
  { key: 'labrador', by: 'aarav', type: 'post', place: 'navrangpura', ago: 1.5, nods: 14,
    text: 'Found a brown Labrador with a red collar near the Navrangpura post office. He’s safe and very happy at my place. If he’s yours, or you know whose, chime in here.',
    chimes: [['meera.d', 'Sharing this with the Naranpura society group.'], ['dhruv.p', 'I think he belongs to someone in Block B at Shanti Kunj. Checking now.'], ['riya.sings', 'Thank you for looking after him.']] },
  { key: 'studentchai', by: 'kunalchai', type: 'business', place: 'navrangpura', ago: 3, nods: 22, title: '2-for-1 cutting chai for students after 5 PM',
    offer: { offer_type: 'bogo', label: '2 for 1', days: 6, after: '17:00', reach_km: 3, redeem: 'code' },
    claims: [['jay.c', 2.5, true], ['riya.sings', 2], ['dhruv.p', 1.8, true], ['meera.d', 1.2], ['sneha.b', 0.6]],
    text: 'Show your college ID, valid all week. Fresh bun maska comes off the tawa at 6. No app, no delivery fee, just walk in.',
    chimes: [['jay.c', 'Coming with the whole hostel floor.'], ['aarav', 'Best bun maska on this side of the river. Not even close.']] },
  { by: 'dhruv.p', type: 'news', place: 'navrangpura', ago: 5, alert: true, nods: 31,
    text: 'Water supply cut on Thursday, 10 AM to 4 PM. Pipeline repair on the stadium-side lanes. Store water on Wednesday night. I’ll post here the moment supply is back.',
    chimes: [['priyasoven', 'Thanks for the heads-up, Dhruv.']] },
  { by: 'aarav', type: 'post', place: 'navrangpura', ago: 8, nods: 17,
    text: 'Whoever painted the new mural opposite the university wall: thank you. Walked past it three times today.' },
  { by: 'aarav', type: 'news', place: 'navrangpura', ago: 10, nods: 40,
    text: 'CG Road night food street is back this weekend. Stalls from 7 PM till midnight near Swastik char rasta. Parking will be chaos, take the metro. The pav bhaji uncle from last year is confirmed.',
    chimes: [['kunalchai', 'We’ll have a chai stall there too.'], ['jay.c', 'Saturday plan sorted.']] },
  { by: 'dhruv.p', type: 'post', place: 'navrangpura', group: 'walkers', ago: 11, nods: 9,
    text: 'Tomorrow, 6:15 AM, usual gate. It’s getting humid, so carry water. New faces welcome, we walk at chatting speed.' },
  { key: 'twobhk', by: 'harsh_t', type: 'rental', place: 'navrangpura', ago: 14, nods: 12, title: '2 BHK near Navrangpura Metro', price: 22000,
    home: home({ kind: 'Apartment', bhk: '2 BHK', bathrooms: 2, balconies: 1, area_sqft: 1050, floor: '3 of 5', lift: true, furnishing: 'Semi-furnished',
      furnished_with: ['Wardrobes', 'Geyser', 'Modular kitchen'], water_sources: ['Corporation', 'Borewell'], power: 'Lifts only', parking: 'Car, covered',
      gas: 'Piped', suits: 'Family', deposit: 66000, maintenance: 1500, lock_in: '11 months', available: 'From 1 Nov',
      visit_slots: ['Weekday evenings', 'Saturday morning', 'Sunday, any time'], landmark: 'Behind the Navrangpura post office',
      address: 'B-304, Shreeji Residency, behind Navrangpura post office' }),
    photos: [['building', 'Outside', 1], ['living', 'Living room', 1], ['bedroom', 'Bedroom', 1], ['kitchen', 'Kitchen', 1], ['balcony', 'Balcony', 1]],
    vouch: ['meera.d', 'dhruv.p', 'kunalchai'],
    text: '3rd floor with lift, covered parking, 5-minute walk to the metro. Morning sun in both bedrooms. Straight from the owner, zero brokerage.',
    chimes: [['jay.c', 'Would you consider two students?'], ['harsh_t', 'Prefer a family for this one, but I have a 1 BHK in Ellisbridge. It’s on my profile.']] },
  { key: 'openmic', by: 'riya.sings', type: 'event', place: 'navrangpura', group: 'indie', ago: 20, nods: 35, title: 'Friday Open Mic at the Kitli',
    starts: nextDow(5, 20), repeat: 'weekly', extra: meet({ style: 'event', venue: "Kunal's Chai Kitli, Navrangpura", find_us: 'Stage corner by the tea counter. The sign-up sheet is on the first table.', capacity: 30 }),
    text: 'Bring a song, a poem, a joke, or just your ears. Eight slots, claim yours below. First time on a stage? This is the kindest room in the city.',
    going: ['aarav', 'kunalchai', 'jay.c', 'polproject', 'sneha.b', 'meera.d', 'tanvi.m'], maybe: ['farhan.clicks', 'dhruv.p'],
    went: [[7, ['aarav', 'kunalchai', 'jay.c', 'polproject', 'meera.d', 'dhruv.p']], [14, ['aarav', 'kunalchai', 'polproject', 'sneha.b']]],
    chimes: [['polproject', 'Slot 1 please. Bringing a new song.'], ['jay.c', 'Slot 4. First time ever, be nice.'], ['riya.sings', 'You’ve both got it.']] },
  { by: 'riya.sings', type: 'post', place: 'navrangpura', ago: 23, nods: 26,
    text: 'Practising on the terrace tonight. Advance apologies to Block C.',
    chimes: [['dhruv.p', 'Block C secretary here. Nobody is complaining.']] },
  { key: 'garba', by: 'dhruv.p', type: 'event', place: 'navrangpura', group: 'garba', ago: 26, nods: 44, title: 'Garba practice at Shanti Kunj',
    starts: istDay(1, 20, 30), repeat: 'daily', extra: meet({ venue: 'Shanti Kunj Society ground, Navrangpura', find_us: 'Come in through the side gate. The music will find you.', pay_own: false }),
    text: 'Every evening till Navratri. We teach the basic 2-taali and 3-taali steps from scratch. Comfortable shoes, water bottle, that’s it.',
    going: ['aarav', 'riya.sings', 'jay.c', 'meera.d', 'priyasoven', 'sneha.b', 'tanvi.m', 'ananya.runs', 'kunalchai'],
    went: [[2, ['aarav', 'riya.sings', 'jay.c', 'meera.d', 'priyasoven', 'tanvi.m']], [3, ['aarav', 'riya.sings', 'meera.d', 'sneha.b']], [4, ['riya.sings', 'priyasoven', 'jay.c']]] },
  { by: 'neighteam', type: 'post', place: 'navrangpura', ago: 30, nods: 58,
    text: 'Welcome to neigh. Your neighbourhood, minus the noise. No reels, no brokers, no commissions. Just what’s actually happening around you, starting right here in Navrangpura.',
    chimes: [['aarav', 'Handing my keys to the whole society.'], ['zoya.walks', 'The old city is coming for you.']] },
  { by: 'jay.c', type: 'post', place: 'navrangpura', ago: 44, nods: 6,
    text: 'Looking for a flatmate near the university side. Budget 7 to 9k. Non-smoker, quiet, and I make a decent dal.',
    chimes: [['harsh_t', 'Sent you a message about a place in Ellisbridge.']] },
  { by: 'kunalchai', type: 'event', place: 'navrangpura', group: 'books', ago: 50, nods: 19, title: 'Books & Chai',
    starts: nextDow(0, 17, 30), repeat: 'monthly', extra: meet({ venue: "Kunal's Chai Kitli, Navrangpura", find_us: 'Look for the stack of books on the long bench.' }),
    text: 'Bring the best thing you read this month, in any language, and tell us about it in two minutes. First cutting chai is on the house.',
    going: ['aarav', 'riya.sings', 'meera.d', 'zoya.walks'],
    went: [[35, ['aarav', 'riya.sings', 'meera.d', 'zoya.walks', 'jay.c']]] },
  { key: 'chaimeet', by: 'neighteam', type: 'event', place: 'navrangpura', group: 'newhere', ago: 52, nods: 27, title: 'Newcomers’ chai meet',
    starts: nextDow(6, 17), repeat: 'monthly', extra: meet({ venue: "Kunal's Chai Kitli, Navrangpura", find_us: 'Look for the table with the orange neigh card. Aarav will introduce you around.', capacity: 14 }),
    text: 'New to the area, or new to neigh? Come have one cutting chai with the people who live around you. No agenda, no speeches, leave whenever you like.',
    going: ['aarav', 'jay.c', 'dhruv.p', 'priyasoven', 'hetal.v', 'kavya.homes'], maybe: ['tanvi.m'],
    went: [[28, ['aarav', 'jay.c', 'dhruv.p', 'priyasoven', 'kunalchai']]] },

  // ── Within 3 km ─────────────────────────────────────────────
  { by: 'meera.d', type: 'news', place: 'naranpura', ago: 6, nods: 21,
    text: 'Road digging on Naranpura main road till Sunday. Traffic is diverted through the inner lane near Vijay char rasta. Leave 10 minutes early if you’re heading to the university.' },
  { by: 'jay.c', type: 'post', place: 'memnagar', ago: 9, nods: 4,
    text: 'Memnagar people: is there a badminton court that isn’t booked out every single evening?',
    chimes: [['meera.d', 'Try the community hall courts before 7 AM.'], ['ananya.runs', 'Satellite has one that’s usually free on weekdays.']] },
  { key: 'sourdough', by: 'priyasoven', type: 'business', place: 'usmanpura', ago: 22, nods: 33, title: 'Saturday sourdough drop: 24 loaves', price: 220,
    offer: { kind: 'drop', qty: 24, ready: nextDow(6, 10), reach_km: 3 },
    claims: [['aarav', 20, false, 2], ['riya.sings', 18, false, 2], ['meera.d', 12, false, 1], ['kunalchai', 8, false, 1], ['hetal.v', 3, false, 2]],
    text: 'Classic, garlic-herb and jowar multigrain. Hold yours and pick up from Usmanpura on Saturday morning, or I deliver within 3 km. No app commission means better prices for you.',
    chimes: [['aarav', 'The garlic-herb one is dangerous.'], ['riya.sings', 'Ordered two.']] },
  { key: 'ewaste', by: 'meera.d', type: 'news', place: 'naranpura', ago: 27, nods: 18,
    text: 'E-waste drive this Sunday, 9 AM to 1 PM at the Naranpura community hall. Old phones, chargers, batteries, cables. Everything goes to a certified recycler.' },
  { by: 'priyasoven', type: 'event', place: 'usmanpura', ago: 30, nods: 15, title: 'Kids’ baking workshop',
    starts: istDay(6, 16, 0), extra: { style: 'event', venue: "Priya's Oven, Usmanpura", capacity: 10, first_timers: true },
    price: 499, text: 'Ages 6 to 12, two hours, everything provided. Kids take home a box of what they bake.', going: ['hetal.v', 'meera.d'] },
  { by: 'farhan.clicks', type: 'post', place: 'paldi', ago: 48, nods: 47,
    text: 'Golden hour on the Sabarmati riverfront yesterday. Some evenings this city just shows off.',
    chimes: [['zoya.walks', 'Frame it.'], ['polproject', 'Album cover material.']] },
  { key: 'onebhk', by: 'harsh_t', type: 'rental', place: 'ellisbridge', ago: 70, nods: 11, title: '1 BHK in Ellisbridge, walk to Law Garden', price: 14500,
    home: home({ kind: 'Apartment', bhk: '1 BHK', area_sqft: 620, floor: '1 of 3', furnishing: 'Furnished', furnished_with: ['Beds', 'Wardrobes', 'AC', 'Fridge', 'Geyser'],
      ac_count: 1, power: 'Full', gas: 'Piped', suits: 'Working professionals', deposit: 30000, maintenance: 'included', lock_in: '6 months',
      visit_slots: ['Weekday evenings', 'Saturday evening'], landmark: 'Two lanes behind Law Garden', address: '12, Pritam Society, Ellisbridge' }),
    photos: [['living', 'Living room', 3], ['bedroom', 'Bedroom', 3], ['bath', 'Bathroom', 3]],
    confirmed: 6,
    text: 'Fully furnished, AC in the bedroom, water round the clock. I live downstairs, so repairs actually get done. Zero brokerage.' },
  { key: 'pg', by: 'kavya.homes', type: 'rental', place: 'naranpura', ago: 96, nods: 8, title: 'Girls’ PG in Naranpura, 2 beds free', price: 8500,
    home: home({ kind: 'PG or hostel', furnishing: 'Furnished', furnished_with: ['Beds', 'Wardrobes', 'Geyser'], power: 'Full', suits: 'Students',
      deposit: 8500, maintenance: 'included', visit_slots: ['Weekday mornings', 'Weekday evenings', 'Sunday, any time'], landmark: 'Near Vijay char rasta', show_phone: true }),
    photos: [['room', 'Room', 2], ['kitchen', 'Kitchen', 2]],
    confirmed: 4,
    text: 'Twin sharing, home-cooked Gujarati thali twice a day, Wi-Fi, 10 minutes to the university. Parents are welcome to visit first.' },

  // ── Within 6 km ─────────────────────────────────────────────
  { key: 'drummer', by: 'polproject', type: 'post', place: 'vastrapur', group: 'indie', ago: 5, nods: 23,
    text: 'The Pol Project is looking for a drummer. Jams on Tuesdays and Thursdays in Vastrapur. Originals, a bit of folk, a lot of fun. Chime in if you’re in.',
    chimes: [['riya.sings', 'Telling the open mic crowd.']] },
  { key: 'choli', by: 'imran.tailor', type: 'business', place: 'kalupur', ago: 18, nods: 29, title: 'Navratri special: chaniya choli stitched in 5 days',
    offer: { offer_type: 'addon', label: 'Free latkans', days: 12, reach_km: 6, redeem: 'mention' },
    text: 'Bring your fabric, we handle the rest. Mirror work, kediyu for men, alterations. Book your slot early, the queue grows every day now.' },
  { key: 'doors', by: 'zoya.walks', type: 'post', place: 'old-city', group: 'heritage', ago: 25, nods: 38,
    text: 'Every pol has a secret door. Found three new ones in Khadia this week. On Sunday’s walk I’ll show you where.',
    chimes: [['farhan.clicks', 'Bringing the camera.'], ['aarav', 'I’m in.']] },
  { by: 'parmarcycles', type: 'business', place: 'maninagar', ago: 28, nods: 12, title: 'Free tyre and brake check this weekend',
    offer: { offer_type: 'addon', label: 'Free check', days: 4, reach_km: 6, redeem: 'mention' },
    text: 'Kids’ cycles, gearless, geared, bring any. Takes 10 minutes. Honest prices if anything needs fixing.' },
  { key: 'heritage', by: 'zoya.walks', type: 'event', place: 'old-city', group: 'heritage', ago: 40, nods: 41, title: 'Sunrise walk through the pols',
    starts: nextDow(0, 7, 0), repeat: 'weekly', price: 200, extra: meet({ pay_own: false, venue: 'Manek Chowk', find_us: 'Under the clock tower. I’ll be the one in a yellow cap.', capacity: 20 }),
    text: 'Two hours through the pols: carved havelis, chabutras, a stepwell most people walk past. We finish with khaman at the corner shop.',
    going: ['aarav', 'farhan.clicks', 'meera.d', 'ananya.runs', 'imran.tailor'],
    went: [[7, ['aarav', 'farhan.clicks', 'meera.d', 'ananya.runs', 'imran.tailor']], [14, ['farhan.clicks', 'meera.d']]] },
  { key: 'yoga', by: 'nisha.yoga', type: 'business', place: 'bodakdev', ago: 44, nods: 20, title: 'Your first yoga class is free',
    offer: { offer_type: 'first', label: 'First class free', days: 30, reach_km: 6, redeem: 'mention' },
    text: 'Hatha and breathwork, batches of eight at most. Sunrise batch at 6 AM, women-only batch at 7:30 AM. Just message and show up.' },
  { by: 'ananya.runs', type: 'event', place: 'satellite', group: 'plants', ago: 46, nods: 16, title: 'Plant swap at the Satellite community garden',
    starts: nextDow(6, 10, 0), extra: meet({ pay_own: false, venue: 'Community garden, Satellite', find_us: 'By the neem tree near the garden gate.' }),
    text: 'Bring cuttings, pots or seeds. Take something home. Tea is on us.', going: ['nisha.yoga', 'sneha.b', 'hetal.v'] },
  { key: 'gig', by: 'polproject', type: 'event', place: 'vastrapur', group: 'indie', ago: 52, nods: 62, title: 'The Pol Project live by Vastrapur Lake',
    starts: istDay(9, 19, 0), extra: { style: 'event', venue: 'Vastrapur Lake open-air theatre', find_us: 'Stage side, left of the steps.' },
    text: 'Our first proper gig. Free entry. Six originals and one Gujarati folk cover you will definitely know.',
    going: ['riya.sings', 'aarav', 'farhan.clicks', 'sneha.b', 'tanvi.m', 'jay.c', 'ananya.runs', 'kunalchai'], maybe: ['meera.d', 'zoya.walks'] },
  { by: 'sneha.b', type: 'event', place: 'prahlad-nagar', group: 'boardgames', ago: 60, nods: 14, title: 'Board game night',
    starts: istDay(4, 19, 30), repeat: 'weekly', price: 150,
    extra: meet({ pay_own: false, venue: 'Dice & Brew café, 2nd floor, Prahlad Nagar', find_us: 'Ask at the counter for the neigh table.', venue_private: true, capacity: 16 }),
    text: 'Catan and Codenames this week. Price includes a drink. Beginners get their own table and a patient explainer.',
    going: ['ananya.runs', 'jay.c', 'tanvi.m'], went: [[7, ['ananya.runs', 'jay.c', 'tanvi.m', 'polproject']]] },
  { by: 'harsh_t', type: 'rental', place: 'satellite', ago: 80, nods: 7, title: 'Shop for rent on Satellite main road', price: 45000,
    home: home({ kind: 'Shop', area_sqft: 350, floor: 'Ground', power: 'Full', parking: 'Bike', deposit: 270000, lock_in: '3 years',
      visit_slots: ['Weekday mornings', 'Saturday morning'], landmark: 'Satellite main road, near the BRTS stop' }),
    photos: [['shopspace', 'Front', 4]],
    confirmed: 9,
    text: '350 sq ft, ground floor, good footfall, shutter and washroom. Deal directly with me.' },
  { by: 'farhan.clicks', type: 'event', place: 'old-city', group: 'photo', ago: 90, nods: 22, title: 'Photo walk: the old city at dawn',
    starts: istDay(11, 6, 15), extra: meet({ pay_own: false, venue: 'Teen Darwaza', find_us: 'Under the middle arch.' }),
    text: 'Phones welcome. We end with a quick critique over chai.', going: ['zoya.walks', 'polproject'] },

  // ── Across the city ─────────────────────────────────────────
  { by: 'tanvi.m', type: 'business', place: 'thaltej', ago: 12, nods: 27, title: 'Kitli & Co. is now open in Thaltej',
    offer: { offer_type: 'percent', label: '10% off', days: 5, reach_km: 6, redeem: 'code', limit: 100 },
    claims: [['sneha.b', 10, true], ['ananya.runs', 8], ['polproject', 5, true], ['aarav', 1]],
    text: 'Masala chai cold brew, khakhra platters, and a quiet corner for working. 10% off everything in our first week.' },
  { key: 'tutor', by: 'hetal.v', type: 'post', place: 'nikol', ago: 20, nods: 5,
    text: 'Looking for a Gujarati and Maths tutor for my son in Class 6, in Nikol. Home tuition preferred, weekday evenings. Recommendations welcome.',
    chimes: [['meera.d', 'Passed this on in Naranpura. A retired teacher on our street might be interested.']] },
  { by: 'rohan.cricket', type: 'event', place: 'chandkheda', group: 'cricket', ago: 24, nods: 13, title: 'Sunday tennis-ball cricket',
    starts: nextDow(0, 7, 0), repeat: 'weekly', extra: meet({ pay_own: false, venue: 'Chandkheda ground', find_us: 'Near the water tank. We’re the ones arguing about the last over.', capacity: 22 }),
    text: 'Friendly match, 12 overs a side. Bring your own water. Wicketkeepers especially wanted.',
    going: ['hetal.v', 'jay.c'], went: [[7, ['hetal.v', 'jay.c']]] },
  { by: 'kavya.homes', type: 'rental', place: 'bopal', ago: 36, nods: 9, title: 'Girls’ PG in Bopal, 2 beds free', price: 7500,
    home: home({ kind: 'PG or hostel', furnishing: 'Furnished', furnished_with: ['Beds', 'Wardrobes', 'Washing machine'], power: 'Full', suits: 'Students',
      deposit: 7500, maintenance: 'included', visit_slots: ['Weekday evenings', 'Saturday morning', 'Sunday, any time'], landmark: '5 minutes from the Bopal BRTS stop', show_phone: true }),
    photos: [['room', 'Room', 0], ['building', 'Outside', 0]],
    text: 'Three meals, laundry, CCTV at the gate, 5 minutes to the BRTS stop. Visit anytime before booking.' },
  { by: 'ananya.runs', type: 'event', place: 'science-city', ago: 72, nods: 30, title: 'Sunday 10K community run',
    starts: istDay(6, 5, 45), extra: { style: 'event', venue: 'Science City road, main gate', first_timers: true },
    text: 'All paces. Water points at 3K and 7K. Stretching session after.', going: ['nisha.yoga', 'sneha.b', 'aarav'] },
  { by: 'rohan.cricket', type: 'news', place: 'motera', ago: 30, nods: 19,
    text: 'Match-day traffic near Motera. Barricades go up around 4 PM, so avoid the stadium road after that. Use the Sabarmati side road or take the metro.' },
];

// ── The Market: homes and things ─────────────────────────────────────
// Photos are [scene, room label, palette] for the sample illustrations.
const MARKET = [
  { key: 'aaravflat', by: 'aarav', type: 'rental', place: 'navrangpura', ago: 30, nods: 6, title: '1 BHK on the floor above ours', price: 13000,
    home: home({ kind: 'Apartment', bhk: '1 BHK', area_sqft: 540, floor: '2 of 2', furnishing: 'Semi-furnished', furnished_with: ['Wardrobes', 'Geyser'],
      water_sources: ['Corporation', 'Borewell'], deposit: 26000, maintenance: 'included', lock_in: '11 months', negotiable: true,
      visit_slots: ['Weekday evenings', 'Saturday morning', 'Sunday, any time'], landmark: 'Lane opposite the stadium gate',
      address: '2nd floor, 14 Sahajanand Society, Navrangpura' }),
    photos: [['living', 'Living room', 4], ['bedroom', 'Bedroom', 4], ['kitchen', 'Kitchen', 4], ['balcony', 'Terrace', 4]],
    vouch: ['riya.sings', 'dhruv.p', 'kunalchai', 'meera.d'],
    text: 'My parents’ old place, one floor above us. Quiet lane, terrace access, 7 minutes to the university. We live downstairs, so anything that breaks gets fixed the same day.' },
  { key: 'rameshflat', by: 'ramesh.patel', type: 'rental', place: 'naranpura', ago: 50, nods: 3, title: '2 BHK in Naranpura, near Vijay char rasta', price: 19500,
    home: home({ kind: 'Apartment', bhk: '2 BHK', bathrooms: 2, balconies: 2, area_sqft: 980, floor: '4 of 7', lift: true, power: 'Lifts only', parking: 'Car',
      gas: 'Piped', suits: 'Family', deposit: 50000, maintenance: 1200, lock_in: '11 months', available: 'From 15 Oct',
      visit_slots: ['Saturday evening', 'Sunday, any time'], landmark: 'Near Vijay char rasta', address: 'C-402, Vrundavan Heights, Naranpura' }),
    photos: [['building', 'Outside', 2], ['living', 'Hall', 2], ['bedroom', 'Bedroom', 2]],
    vouch: ['meera.d'],
    text: 'Newly painted, cross ventilation, both bedrooms have balconies. I’m the owner, not an agent.' },
  { key: 'riyaroom', by: 'riya.sings', type: 'rental', place: 'navrangpura', ago: 60, nods: 9, title: 'A room in our flat, Navrangpura', price: 9000,
    home: home({ kind: 'Room in a shared flat', furnishing: 'Furnished', furnished_with: ['Beds', 'Wardrobes', 'Washing machine', 'Fridge'],
      suits: 'Working professionals', deposit: 18000, maintenance: 'included', available: 'From 1 Nov', landmark: 'Near the Navrangpura bus stand' }),
    photos: [['room', 'Your room', 0], ['living', 'Shared hall', 0]],
    text: 'Two of us (a singer and an architect) looking for a third. Own room, shared kitchen. You’ll hear a guitar sometimes. We cook together on Sundays.',
    chimes: [['jay.c', 'Would a student be okay?'], ['riya.sings', 'Sure, if you don’t mind some Friday noise.']] },
  { by: 'dhruv.p', type: 'rental', place: 'navrangpura', ago: 19 * 24, nods: 2, title: '1 RK in Shanti Kunj', price: 7000,
    home: home({ kind: 'Apartment', bhk: '1 RK', area_sqft: 300, floor: 'Ground', suits: 'Students', deposit: 14000,
      visit_slots: ['Weekday evenings'], landmark: 'Shanti Kunj Society, Block D' }),
    photos: [['room', 'Room', 3]],
    text: 'Small and simple, on the ground floor, right next to the garba ground. Good for a student.' },
  { by: 'meera.d', type: 'rental', place: 'memnagar', ago: 40, nods: 5, title: '3 BHK house in Memnagar with a garden', price: 38000,
    home: home({ kind: 'Independent house', bhk: '3 BHK', bathrooms: 3, balconies: 1, area_sqft: 1800, floor: 'Ground + 1', furnishing: 'Semi-furnished',
      furnished_with: ['Wardrobes', 'Geyser', 'Modular kitchen', 'AC'], ac_count: 2, water_sources: ['Corporation', 'Borewell'], power: 'Full',
      parking: 'Car, covered', gas: 'Piped', pets: true, suits: 'Family', deposit: 114000, lock_in: '11 months', available: 'From 1 Dec',
      visit_slots: ['Saturday morning', 'Sunday, any time'], landmark: 'Behind the Memnagar fire station' }),
    photos: [['building', 'Outside', 4], ['living', 'Living room', 0], ['kitchen', 'Kitchen', 0], ['balcony', 'Garden', 0]],
    text: 'My parents are moving to Baroda. A garden with a mango tree, pets welcome, a very quiet street.' },
  // Rented recently. They no longer show, but tell people what similar homes go for.
  { by: 'harsh_t', type: 'rental', place: 'navrangpura', ago: 40 * 24, title: '2 BHK near Stadium circle', price: 20500, closed: 'rented',
    home: home({ kind: 'Apartment', bhk: '2 BHK', furnishing: 'Semi-furnished' }), photos: [['living', 'Living room', 2]], text: 'Rented to a lovely family.' },
  { by: 'dhruv.p', type: 'rental', place: 'naranpura', ago: 60 * 24, title: '2 BHK in Naranpura', price: 21000, closed: 'rented',
    home: home({ kind: 'Apartment', bhk: '2 BHK' }), photos: [['bedroom', 'Bedroom', 0]], text: 'Rented within a week.' },
  { by: 'kavya.homes', type: 'rental', place: 'usmanpura', ago: 80 * 24, title: '2 BHK in Usmanpura', price: 24000, closed: 'rented',
    home: home({ kind: 'Apartment', bhk: '2 BHK', furnishing: 'Furnished' }), photos: [['living', 'Living room', 1]], text: 'Rented.' },
  { by: 'meera.d', type: 'rental', place: 'naranpura', ago: 50 * 24, title: '1 BHK in Naranpura', price: 12500, closed: 'rented',
    home: home({ kind: 'Apartment', bhk: '1 BHK' }), photos: [['bedroom', 'Bedroom', 2]], text: 'Rented.' },
  { by: 'harsh_t', type: 'rental', place: 'ellisbridge', ago: 90 * 24, title: '1 BHK near Law Garden', price: 15000, closed: 'rented',
    home: home({ kind: 'Apartment', bhk: '1 BHK', furnishing: 'Furnished' }), photos: [['living', 'Living room', 3]], text: 'Rented.' },

  { key: 'boxes', by: 'aarav', type: 'item', place: 'navrangpura', ago: 6, nods: 4, title: 'Moving boxes, about 20',
    thing: thing({ category: 'Home and kitchen', mode: 'free', handover: ['pickup'] }), photos: [['boxes', null, 0]],
    text: 'Sturdy ones, used once. Take all of them or a few. Pick up from my gate any evening.' },
  { key: 'guitar', by: 'riya.sings', type: 'item', place: 'navrangpura', ago: 26, nods: 11, title: 'Yamaha F310 acoustic guitar', price: 5500, hold: ['aarav', 3],
    thing: thing({ category: 'Music', negotiable: true, bought_year: 2021, flaws: 'Small scratch near the bridge' }), photos: [['guitar', null, 3], ['guitar', null, 1]],
    text: 'My first guitar. I’ve upgraded, so it needs a new home. Comes with a soft case and a capo.' },
  { key: 'cycle', by: 'ananya.runs', type: 'item', place: 'satellite', ago: 30, nods: 7, title: 'Hercules geared cycle, 21 speed', price: 4200, hold: ['jay.c', 5],
    thing: thing({ category: 'Cycles and vehicles', bought_year: 2022, bill: true, size: '26 inch' }), photos: [['cycle', null, 1]],
    text: 'Serviced last month at Parmar Cycle Works. Moving to a road bike.' },
  { by: 'meera.d', type: 'item', place: 'naranpura', ago: 16, nods: 3, title: 'Study table with a drawer', price: 1800,
    thing: thing({ category: 'Furniture', negotiable: true, size: '4 x 2 ft', handover: ['pickup'] }), photos: [['table', null, 0]],
    text: 'Solid sheesham top. Needs two people to carry.' },
  { by: 'polproject', type: 'item', place: 'vastrapur', ago: 40, nods: 2, title: 'Office chair, mesh back', price: 2500,
    thing: thing({ category: 'Furniture', condition: 'Fair', flaws: 'Left armrest wobbles a little', handover: ['pickup', 'drop'], drop_km: 3 }), photos: [['chair', null, 1]],
    text: 'Comfortable for long sessions. I’ll drop it within 3 km.' },
  { by: 'hetal.v', type: 'item', place: 'nikol', ago: 55, nods: 6, title: 'Baby cot with mattress', price: 3500,
    thing: thing({ category: 'Kids', condition: 'Like new', bought_year: 2024, bill: true, handover: ['pickup'] }), photos: [['cot', null, 4]],
    text: 'Barely used. My little one refused to sleep anywhere but with us.' },
  { by: 'sneha.b', type: 'item', place: 'prahlad-nagar', ago: 20, nods: 2, title: 'Bajaj mixer grinder, 750 W', price: 1200,
    thing: thing({ category: 'Appliances', bought_year: 2022 }), photos: [['mixer', null, 2]],
    text: 'Three jars. Works perfectly, I got a new one as a gift.' },
  { by: 'jay.c', type: 'item', place: 'memnagar', ago: 34, nods: 5, title: 'Engineering books, semesters 3 and 4', price: 600,
    thing: thing({ category: 'Books', condition: 'Fair', flaws: 'Some highlighting', handover: ['meet'] }), photos: [['books', null, 3]],
    text: 'GTU syllabus. Maths, digital electronics, data structures and more. All six for 600.' },
  { by: 'zoya.walks', type: 'item', place: 'old-city', ago: 48, nods: 9, title: 'A bundle of old Gujarati novels',
    thing: thing({ category: 'Books', mode: 'free', condition: 'Fair', handover: ['pickup'] }), photos: [['books', null, 4]],
    text: 'Munshi, Meghani, a few Dhumketu. Free to anyone who will actually read them.' },
  { by: 'farhan.clicks', type: 'item', place: 'paldi', ago: 70, nods: 8, title: 'Canon EF 50mm f/1.8 STM lens', price: 6500,
    thing: thing({ category: 'Electronics', condition: 'Like new', bought_year: 2023, bill: true, handover: ['meet'] }), photos: [['lens', null, 3]],
    text: 'Sharp, fast, tiny. Box and caps included.' },
  { by: 'priyasoven', type: 'item', place: 'usmanpura', ago: 12, nods: 12, title: 'Chaniya choli, worn once', price: 1500,
    thing: thing({ category: 'Fashion', condition: 'Like new', size: 'M' }), photos: [['choli', null, 0]],
    text: 'Mirror work, stitched by Pathan Tailors last year. Just in time for Navratri.' },
  { by: 'kunalchai', type: 'item', place: 'navrangpura', ago: 90 * 24, title: 'Wooden bookshelf', price: 1200, closed: 'sold',
    thing: thing({ category: 'Furniture' }), photos: [['shelf', null, 1]], text: 'Sold.' },
];

// Visit requests: [visitor, listing, slot, note, status, hours ago].
const VISITS = [
  ['jay.c', 'aaravflat', 'Weekday evenings', 'Student at the university. Quiet, vegetarian, no parties.', 'pending', 5],
  ['polproject', 'aaravflat', 'Saturday morning', 'Would a keyboard be okay till 9 PM?', 'pending', 2],
  ['aarav', 'twobhk', 'Saturday morning', 'For my cousin’s family, moving from Surat.', 'accepted', 30],
  ['jay.c', 'onebhk', 'Weekday evenings', 'Could two of us share it?', 'pending', 20],
  ['hetal.v', 'rameshflat', 'Sunday, any time', null, 'pending', 8],
];

// ── Shops ──────────────────────────────────────────────────────────
// stamps: { username: visits stamped }. rewards: rewards already taken.
const SHOPS = [
  { owner: 'kunalchai', name: "Kunal's Chai Kitli", category: 'Chai and snacks', tagline: 'Cutting chai and bun maska, two minutes from the university gate.',
    since: 2019, sells: ['Cutting chai', 'Bun maska', 'Maggi', 'Vada pav'], price: 'Under ₹100', address: 'Opposite the university gate, Navrangpura',
    hours: { open: '07:00', close: '23:00', closed: [] }, payments: ['UPI', 'Cash'], languages: ['Gujarati', 'Hindi', 'English'],
    stamp: [10, 'A cutting chai and bun maska on us'], plus: 22, cover: ['chai', 0],
    items: [['Cutting chai', 15], ['Masala chai', 20], ['Bun maska', 30], ['Cheese maska', 45], ['Vada pav', 25], ['Masala Maggi', 50]],
    recs: ['aarav', 'riya.sings', 'jay.c', 'meera.d', 'dhruv.p', 'polproject', 'sneha.b'],
    stamps: { aarav: 6, 'riya.sings': 11, 'jay.c': 3, 'meera.d': 4, 'dhruv.p': 8 } },
  { owner: 'priyasoven', name: "Priya's Oven", category: 'Bakery', tagline: 'Sourdough, cakes and cookies from a home kitchen.',
    since: 2021, sells: ['Sourdough', 'Cakes', 'Cookies', 'Banana bread'], price: '₹100–500', address: 'Usmanpura, near the riverfront road',
    hours: { open: '10:00', close: '20:00', closed: ['mon'] }, payments: ['UPI', 'Cash'], languages: ['Gujarati', 'Hindi', 'English'], delivery: 3,
    stamp: [6, 'A loaf of your choice'], cover: ['bakery', 4],
    items: [['Classic sourdough', 220], ['Garlic-herb sourdough', 260], ['Jowar multigrain', 240], ['Choco-chip cookies (6)', 180], ['Banana bread', 280]],
    recs: ['aarav', 'riya.sings', 'meera.d', 'kunalchai'], stamps: { aarav: 2, 'riya.sings': 4 } },
  { owner: 'tanvi.m', name: 'Kitli & Co. Café', category: 'Café', tagline: 'Chai meets cold brew. A quiet corner to work from.',
    since: 2026, sells: ['Cold brew', 'Khakhra platters', 'Filter coffee'], price: '₹100–500', address: 'Thaltej, off the SG Highway service road',
    hours: { open: '08:00', close: '22:30', closed: [] }, payments: ['UPI', 'Card', 'Cash'], languages: ['Gujarati', 'Hindi', 'English'], plus: 25, cover: ['cafe', 2],
    items: [['Masala chai cold brew', 140], ['Filter coffee', 90], ['Khakhra platter', 180], ['Thepla wrap', 120]],
    recs: ['sneha.b', 'ananya.runs'] },
  { owner: 'parmarcycles', name: 'Parmar Cycle Works', category: 'Repairs', tagline: 'Cycle repairs and servicing, honest prices since 1998.',
    since: 1998, sells: ['Repairs', 'Servicing', 'Spare parts'], price: '₹100–500', address: 'Near Maninagar railway crossing',
    hours: { open: '09:00', close: '20:00', closed: ['sun'] }, payments: ['UPI', 'Cash'], languages: ['Gujarati', 'Hindi'], cover: ['tools', 1],
    items: [['Puncture repair', 50], ['Full service', 350], ['Brake set', 150], ['Chain replacement', 250]],
    recs: ['zoya.walks', 'ananya.runs'] },
  { owner: 'imran.tailor', name: 'Pathan Tailors', category: 'Tailoring', tagline: 'Three generations of chaniya cholis, kediyus and alterations.',
    since: 1968, sells: ['Chaniya choli', 'Kediyu', 'Alterations'], price: '₹500+', address: 'Relief Road, near Kalupur',
    hours: { open: '10:30', close: '21:00', closed: ['fri'] }, payments: ['UPI', 'Cash'], languages: ['Gujarati', 'Hindi', 'Urdu'], cover: ['tailor', 3],
    items: [['Chaniya choli stitching', 1800], ['Kediyu', 900], ['Alterations', 150]],
    recs: ['zoya.walks', 'farhan.clicks', 'priyasoven'] },
  { owner: 'nisha.yoga', name: 'Sunrise Yoga Studio', category: 'Fitness', tagline: 'Small-batch hatha and breathwork. Eight people at most.',
    since: 2022, sells: ['Hatha yoga', 'Breathwork', 'Women-only batch'], price: '₹100–500', address: 'Bodakdev, behind the Judges Bungalow road',
    hours: { open: '06:00', close: '10:00', closed: ['sun'] }, payments: ['UPI', 'Cash'], languages: ['Gujarati', 'Hindi', 'English'],
    stamp: [8, 'A free class'], cover: ['yoga', 1],
    items: [['Drop-in class', 300], ['12 classes', 2400], ['Private session', 900]],
    recs: ['ananya.runs', 'sneha.b'], stamps: { 'ananya.runs': 5 } },
];

// Word travelling: who passed which neigh on, and how many hours ago.
const PASSES = [
  ['riya.sings', 'gig', 20], ['sneha.b', 'gig', 40], ['aarav', 'heritage', 12], ['aarav', 'doors', 18],
  ['farhan.clicks', 'doors', 20], ['meera.d', 'tutor', 10], ['dhruv.p', 'ewaste', 20], ['kunalchai', 'sourdough', 15],
  ['jay.c', 'drummer', 3], ['ananya.runs', 'yoga', 30], ['zoya.walks', 'choli', 12], ['meera.d', 'labrador', 1],
  ['zoya.walks', 'labrador', 0.5], ['priyasoven', 'chaimeet', 20], ['jay.c', 'pg', 60],
];

const rng = (() => {
  let s = 20260929;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
})();
const shuffled = (list) => list.map((x) => [rng(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

// The end of the IST day that `ms` falls on, as UTC.
function istEndOf(ms) {
  const ist = new Date(ms + IST_MIN * 60e3);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 23, 59, 59) - IST_MIN * 60e3).toISOString();
}

function offerExtra(o, createdMs) {
  if (o.kind === 'drop') {
    return { kind: 'drop', label: 'Drop', qty: o.qty, ready_at: o.ready, valid_to: istEndOf(new Date(o.ready).getTime()), reach_km: o.reach_km };
  }
  return {
    kind: 'offer', offer_type: o.offer_type, label: o.label, valid_to: istEndOf(createdMs + o.days * 864e5),
    after: o.after || null, reach_km: o.reach_km, limit: o.limit || null, redeem: o.redeem,
  };
}

function claimCode(shopName) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let i = 0; i < 4; i++) tail += alphabet[Math.floor(rng() * alphabet.length)];
  return `${shopName.replace(/[^a-z]/gi, '').slice(0, 4).toUpperCase()}-${tail}`;
}

// Writes a sample illustration into uploads and returns its URL.
let artCount = 0;
function art(scene, palette) {
  const name = `sample-${String(++artCount).padStart(3, '0')}-${scene}.svg`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), sampleArt(scene, palette));
  return `/uploads/${name}`;
}

export function seed() {
  const hash = hashPassword(SAMPLE_PASSWORD);
  const ids = {};
  const home = {};
  tx(() => {
    const insertUser = db.prepare(
      `INSERT INTO users (username, name, password_hash, bio, phone, place_id, lat, lng, is_business, business_name,
        business_category, now_text, now_at, invite_code, invited_by, is_admin, access, is_sample, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    USERS.forEach((u, i) => {
      const p = placeById(u.place);
      const at = jitter(p.lat, p.lng, 250);
      const info = insertUser.run(
        u.username, u.name, hash, u.bio || '', u.phone || null, p.id, at.lat, at.lng,
        u.biz ? 1 : 0, u.biz?.[0] ?? null, u.biz?.[1] ?? null, u.now?.[0] ?? null, u.now ? hoursAgo(u.now[1]) : null,
        makeInviteCode(u.username), u.by ? ids[u.by] : null, u.admin ? 1 : 0, u.access || 'member', hoursAgo(24 * (60 - i * 2))
      );
      ids[u.username] = Number(info.lastInsertRowid);
      home[u.username] = at;
    });

    const groupIds = {};
    for (const g of GROUPS) {
      const p = placeById(g.place);
      const info = db
        .prepare('INSERT INTO community_groups (name, description, icon, category, place_id, lat, lng, creator_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(g.name, g.desc, g.icon, g.category, p.id, p.lat, p.lng, ids[g.by], hoursAgo(24 * 20));
      groupIds[g.key] = Number(info.lastInsertRowid);
      db.prepare("INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)").run(groupIds[g.key], ids[g.by], hoursAgo(24 * 20));
      g.members.forEach((m, i) =>
        db.prepare('INSERT INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)').run(groupIds[g.key], ids[m], hoursAgo(24 * (18 - i * 2) + 5))
      );
    }

    const shopIds = {};
    for (const sh of SHOPS) {
      const owner = USERS.find((u) => u.username === sh.owner);
      const place = placeById(owner.place);
      const at = jitter(place.lat, place.lng, 400);
      const info = db
        .prepare(
          `INSERT INTO shops (owner_id, name, category, tagline, since_year, sells, price_range, address, lat, lng, place_id, hours, contact,
             payments, delivery_km, languages, cover, stamp_goal, stamp_reward, plan, plan_until, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          ids[sh.owner], sh.name, sh.category, sh.tagline, sh.since, JSON.stringify(sh.sells), sh.price, sh.address, at.lat, at.lng, place.id,
          JSON.stringify(sh.hours), JSON.stringify({ whatsapp: true, call: true }), JSON.stringify(sh.payments), sh.delivery ?? null,
          JSON.stringify(sh.languages), art(...sh.cover), sh.stamp?.[0] ?? null, sh.stamp?.[1] ?? null, sh.plus ? 'plus' : 'free',
          sh.plus ? new Date(Date.now() + sh.plus * 864e5).toISOString() : null, hoursAgo(24 * 40)
        );
      const sid = Number(info.lastInsertRowid);
      shopIds[sh.owner] = sid;
      db.prepare('UPDATE users SET is_business = 1, business_name = ?, business_category = ? WHERE id = ?').run(sh.name, sh.category, ids[sh.owner]);
      sh.items.forEach(([name, price], i) => db.prepare('INSERT INTO shop_items (shop_id, name, price, position) VALUES (?, ?, ?, ?)').run(sid, name, price, i));
      (sh.recs || []).forEach((u, i) => db.prepare('INSERT INTO shop_recs (shop_id, user_id, created_at) VALUES (?, ?, ?)').run(sid, ids[u], hoursAgo(24 * (i * 3 + 1))));
      // One stamp per visit, on different days, the latest few this week.
      for (const [u, n] of Object.entries(sh.stamps || {})) {
        for (let k = 0; k < n; k++) {
          db.prepare("INSERT INTO stamps (shop_id, user_id, kind, created_at) VALUES (?, ?, 'stamp', ?)").run(sid, ids[u], hoursAgo(24 * (k * 2 + 1) + 7 + rng() * 6));
        }
      }
    }

    const everyone = Object.values(ids);
    const note = db.prepare(
      'INSERT INTO notifications (user_id, actor_id, kind, post_id, group_id, body, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const postIds = {};
    const postInfo = {};

    for (const p of [...POSTS, ...MARKET]) {
      const place = placeById(p.place);
      const pt = jitter(place.lat, place.lng, 750);
      const extra = { ...(p.extra || {}) };
      if (p.type === 'news') extra.alert = !!p.alert;
      if (p.type === 'event') extra.repeat = p.repeat || null;
      if (p.type === 'rental') Object.assign(extra, p.home);
      if (p.type === 'item') Object.assign(extra, p.thing);
      if (p.offer) Object.assign(extra, offerExtra(p.offer, Date.now() - p.ago * 3600e3));
      if (p.closed) Object.assign(extra, { outcome: p.closed, closed_at: hoursAgo(p.ago * 0.7) });
      const created = hoursAgo(p.ago);
      const listing = p.type === 'rental' || p.type === 'item';
      const photos = (p.photos || []).map(([scene, label, palette]) => ({ url: art(scene, palette), label }));
      let status = 'active';
      let heldBy = null;
      let heldUntil = null;
      if (p.closed) status = 'closed';
      if (p.hold) {
        status = 'held';
        heldBy = ids[p.hold[0]];
        heldUntil = new Date(Date.now() + (24 - p.hold[1]) * 3600e3).toISOString();
      }
      const info = db
        .prepare(
          `INSERT INTO posts (user_id, type, text, title, image, price, starts_at, extra, lat, lng, place_id, group_id, shop_id,
             status, confirmed_at, held_by, held_until, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(ids[p.by], p.type, p.text || '', p.title || null, photos[0]?.url ?? null, p.price ?? null, p.starts || null,
          JSON.stringify(extra), pt.lat, pt.lng, place.id, p.group ? groupIds[p.group] : null, p.offer ? shopIds[p.by] ?? null : null,
          status, listing ? (p.confirmed ? hoursAgo(p.confirmed) : created) : null, heldBy, heldUntil, created);
      const postId = Number(info.lastInsertRowid);
      photos.forEach((ph, i) => db.prepare('INSERT INTO post_photos (post_id, url, label, position) VALUES (?, ?, ?, ?)').run(postId, ph.url, ph.label, i));
      (p.vouch || []).forEach((u, i) => db.prepare('INSERT INTO vouches (post_id, user_id, created_at) VALUES (?, ?, ?)').run(postId, ids[u], hoursAgo(p.ago * (0.8 - i * 0.1))));
      if (p.hold) note.run(ids[p.by], heldBy, 'hold', postId, null, 'wants it and is holding it for 24 hours', 1, hoursAgo(p.hold[1]));
      for (const [u, hAgo, redeemed, qty] of p.claims || []) {
        const at = Math.min(hAgo, p.ago * 0.95);
        db.prepare('INSERT INTO offer_claims (post_id, user_id, code, qty, created_at, redeemed_at) VALUES (?, ?, ?, ?, ?, ?)').run(
          postId, ids[u], claimCode(SHOPS.find((x) => x.owner === p.by).name), qty || 1, hoursAgo(at), redeemed ? hoursAgo(at * 0.6) : null
        );
      }
      if (p.key) postIds[p.key] = postId;
      postInfo[postId] = p;
      const author = ids[p.by];
      const others = everyone.filter((id) => id !== author);

      const nodders = shuffled(others).slice(0, Math.min(p.nods || 0, others.length));
      nodders.forEach((uid, i) => {
        const at = hoursAgo(p.ago * (1 - (i + 1) / (nodders.length + 2)));
        db.prepare('INSERT INTO likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(postId, uid, at);
        if (i < 3) note.run(author, uid, 'nod', postId, null, 'nodded at your neigh', 1, at);
      });
      // "Seen by": most of the neighbourhood, more for popular neighs.
      shuffled(others)
        .slice(0, Math.max(nodders.length, Math.round(others.length * (0.55 + rng() * 0.4))))
        .forEach((uid) => db.prepare('INSERT OR IGNORE INTO post_views (post_id, user_id, created_at) VALUES (?, ?, ?)').run(postId, uid, created));
      for (const [status, list] of [['going', p.going || []], ['maybe', p.maybe || []]]) {
        list.forEach((u, i) => {
          const at = hoursAgo(p.ago * (1 - (i + 1) / (list.length + 2)));
          db.prepare('INSERT INTO rsvps (post_id, user_id, status, created_at) VALUES (?, ?, ?, ?)').run(postId, ids[u], status, at);
          if (status === 'going' && i < 2) note.run(author, ids[u], 'rsvp', postId, null, `is going to ${p.title}`, 1, at);
        });
      }
      // Past occurrences of repeating meetups, and who showed up.
      for (const [daysAgo, people] of p.went || []) {
        const occurrence = daysBefore(p.starts, daysAgo);
        if (new Date(occurrence).getTime() > Date.now()) continue; // attendance is only ever in the past
        for (const u of people) {
          db.prepare('INSERT OR IGNORE INTO checkins (post_id, user_id, occurrence, created_at) VALUES (?, ?, ?, ?)').run(
            postId, ids[u], occurrence, new Date(new Date(occurrence).getTime() + 30 * 60e3).toISOString()
          );
        }
      }
      (p.chimes || []).forEach(([u, text], i) => {
        const at = hoursAgo(p.ago * (1 - (i + 1) / ((p.chimes.length || 1) + 1.5)));
        db.prepare('INSERT INTO comments (post_id, user_id, text, created_at) VALUES (?, ?, ?, ?)').run(postId, ids[u], text, at);
        if (ids[u] !== author) note.run(author, ids[u], 'chime', postId, null, `chimed in: ${text.slice(0, 80)}`, 1, at);
      });
    }

    for (const [who, key, ago] of PASSES) {
      const postId = postIds[key];
      const at = hoursAgo(Math.min(ago, postInfo[postId].ago * 0.9));
      db.prepare('INSERT INTO passes (post_id, user_id, lat, lng, created_at) VALUES (?, ?, ?, ?, ?)').run(
        postId, ids[who], home[who].lat, home[who].lng, at
      );
      note.run(ids[postInfo[postId].by], ids[who], 'pass', postId, null, 'passed on your neigh', 1, at);
    }

    for (const [who, key, slot, text, status, ago] of VISITS) {
      const postId = postIds[key];
      const owner = ids[postInfo[postId].by];
      db.prepare('INSERT INTO visit_requests (post_id, user_id, slot, note, status, share_phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        postId, ids[who], slot, text, status, status === 'accepted' ? 1 : 0, hoursAgo(ago)
      );
      note.run(owner, ids[who], 'visit', postId, null, `would like to visit (${slot})${text ? `: ${text.slice(0, 60)}` : ''}`, 1, hoursAgo(ago));
      if (status === 'accepted') {
        note.run(ids[who], owner, 'visit_ok', postId, null, `said yes to your visit (${slot}). The address is on the listing now.`, 1, hoursAgo(ago * 0.8));
      }
    }

    // Leave the demo account's recent activity unread so the badge shows.
    note.run(ids.aarav, ids['jay.c'], 'joined', null, null, 'joined neigh with your key', 0, hoursAgo(0.8));
    note.run(ids.aarav, ids['dhruv.p'], 'meetup', postIds.garba, groupIds.garba, 'is hosting a meetup in Navratri Garba Practice', 0, hoursAgo(26));
    db.prepare('UPDATE notifications SET read = 0 WHERE user_id = ? AND created_at > ?').run(ids.aarav, hoursAgo(4));
  });
  console.log(`Seeded ${USERS.length} neighbours, ${GROUPS.length} groups, ${POSTS.length} neighs, ${MARKET.length} listings, ${SHOPS.length} shops, ${PASSES.length} passes.`);
  seedMeet();
}

// ── Meet: events that sell passes ────────────────────────────────────
// Navratri runs nine nights from yesterday, so tonight is always night 2.
// Added to an existing sample database too (see index.js), without a reseed.
const MEET_ORGANISERS = [
  { username: 'rangtaali', name: 'Mihir Thakkar', place: 'thaltej', by: 'tanvi.m', phone: '9000000012', biz: ['Rangtaali Events', 'Events'], upi: 'rangtaali@okicici',
    bio: 'Navratri nights with a live dhol and band, every year since 2015.' },
  { username: 'sabar.events', name: 'Kiran Solanki', place: 'paldi', by: 'farhan.clicks', phone: '9000000014', biz: ['Sabar Events', 'Events'], upi: 'sabarevents@okaxis',
    bio: 'Dandiya on the lawns by the river, and concerts the rest of the year.' },
];

// Kinds for the meetups posted from the composer, so Meet's filters find them.
const CATEGORY_OF = {
  'Friday Open Mic at the Kitli': 'Music', 'Garba practice at Shanti Kunj': 'Garba & dandiya', 'Books & Chai': 'Meetups',
  'Newcomers’ chai meet': 'Meetups', 'Kids’ baking workshop': 'Workshops', 'Sunrise walk through the pols': 'Walks',
  'Plant swap at the Satellite community garden': 'Meetups', 'The Pol Project live by Vastrapur Lake': 'Music', 'Board game night': 'Meetups',
  'Photo walk: the old city at dawn': 'Walks', 'Sunday tennis-ball cricket': 'Sports', 'Sunday 10K community run': 'Sports',
};

// [days from today, hour, minute, hours long] for each night.
const navratri = (hh, mm, hours) => Array.from({ length: 9 }, (_, i) => [i - 1, hh, mm, hours]);

// passes: [name, note, price, admits, how many a night (in all for a season
// pass), share of sales, season]. fill: how full each night gets.
const TICKETED = [
  { by: 'rangtaali', place: 'thaltej', ago: 24 * 14, title: 'Rangtaali Garba 2026', category: 'Garba & dandiya',
    venue: 'Aangan Party Plot, Thaltej', cover: { motif: 0, palette: 0 }, names: true,
    text: 'Nine nights of garba with a live dhol and band on the biggest ground in Thaltej. Food stalls, a separate circle for kids, and the band plays till 1 AM.',
    rules: ['Traditional wear only', 'Entry closes at 11 PM', 'Parking at Gate 2, ₹50'],
    nights: navratri(20, 30, 4.5), capacity: 1200,
    passes: [
      ['Single pass', 'One entry', 349, 1, 500, 0.46], ['Couple pass', 'Two entries, come in together', 649, 2, 250, 0.34],
      ['Group of 4', 'Four entries · kids under 10 free', 1199, 4, 60, 0.12], ['Season pass', 'Every night, one person. Photo ID at the first entry.', 2499, 1, 150, 0, true],
    ],
    season: 110, fill: [0.94, 0.66, 0.5, 0.42, 0.47, 0.88, 1, 0.74, 0.55],
    mine: { night: 1, pass: 'Couple pass', names: 'Aarav Shah & Riya Patel', method: 'upi_app' } },
  { by: 'aarav', place: 'navrangpura', ago: 24 * 10, title: 'Sahajanand Society Navratri', category: 'Garba & dandiya',
    venue: 'Sahajanand Society compound, Navrangpura', cover: { motif: 1, palette: 1 }, names: true, upi: 'aarav.shah@okhdfc',
    text: 'Our society’s Navratri in the compound, like every year. Residents come free. Friends and family are welcome with a guest pass, which pays for the band and the prasad.',
    rules: ['Residents, bring your society card', 'Guests come in with a resident', 'Music stops at midnight'],
    nights: navratri(21, 0, 3), capacity: 250,
    passes: [
      ['Residents', 'Families living in Sahajanand. Add your flat number.', 0, 1, null, 0.5], ['Guest pass', 'Friends and family of residents', 150, 1, 120, 0.4],
      ['Guest family pass', 'Up to 4 guests together', 450, 4, 20, 0.1],
    ],
    fill: [0.92, 0.64, 0.5, 0.44, 0.48, 0.84, 0.96, 0.62, 0.5] },
  { by: 'sabar.events', place: 'paldi', ago: 24 * 12, title: 'Riverside Dandiya Nights', category: 'Garba & dandiya',
    venue: 'Riverside Lawns, Paldi', cover: { motif: 2, palette: 2 },
    text: 'Dandiya on the lawns by the river, with a DJ till 1 AM. Forgot your sticks? They’re on sale at the gate.',
    rules: ['Dandiya sticks on sale at the gate', 'Traditional wear preferred', 'No entry after 11:30 PM'],
    nights: navratri(21, 0, 4), capacity: 700,
    passes: [['Single pass', 'One entry', 499, 1, 400, 0.7], ['Couple pass', 'Two entries, come in together', 899, 2, 150, 0.3], ['Season pass', 'Every night, one person', 2999, 1, 80, 0, true]],
    season: 80, fill: [0.8, 0.55, 0.4, 0.36, 0.42, 0.86, 0.97, 0.6, 0.46] },
  { by: 'dhruv.p', place: 'navrangpura', ago: 72, title: 'Garba basics in one evening', category: 'Workshops',
    venue: 'Shanti Kunj community hall, Navrangpura', cover: { motif: 3, palette: 3 },
    text: 'Never done garba, or forgot it all since last year? In 90 minutes we go through 2-taali, 3-taali and the dodhiyu, slowly. You’ll be ready for the big grounds by night.',
    rules: ['Comfortable shoes', 'Beginners only, really'],
    nights: 'saturday', capacity: 40,
    passes: [['Class pass', 'Shoes off, water bottle on', 199, 1, null, 1]],
    fill: [0.7], mine: { night: 0, pass: 'Class pass', names: 'Aarav Shah', method: 'upi_id' } },
];

const FIRST = ['Aditi', 'Bhavin', 'Chirag', 'Dhara', 'Ekta', 'Foram', 'Gaurav', 'Hiral', 'Ishan', 'Jinal', 'Karan', 'Komal', 'Mansi', 'Nirav',
  'Pooja', 'Parth', 'Ronak', 'Shreya', 'Tejas', 'Urvi', 'Vishal', 'Yash', 'Zeel', 'Krupa', 'Nidhi', 'Dev', 'Riddhi', 'Meet', 'Sejal', 'Hardik'];
const LAST = ['Patel', 'Shah', 'Desai', 'Mehta', 'Joshi', 'Trivedi', 'Pandya', 'Parikh', 'Modi', 'Vyas', 'Dave', 'Bhatt', 'Thakkar', 'Chauhan', 'Solanki', 'Parmar'];
const pickOne = (list) => list[Math.floor(rng() * list.length)];
const guestNames = (admits) => {
  const one = `${pickOne(FIRST)} ${pickOne(LAST)}`;
  return admits === 1 ? one : admits === 2 ? `${one} & ${pickOne(FIRST)}` : `${one} + ${admits - 1}`;
};
const PAY = ['upi_app', 'upi_app', 'upi_app', 'upi_id', 'card', 'netbanking'];

export function seedMeet() {
  const now = Date.now();
  const idOf = (u) => db.prepare('SELECT id FROM users WHERE username = ?').get(u)?.id;
  const random = (n) => Math.floor(rng() * n);
  let tickets = 0;
  tx(() => {
    for (const u of MEET_ORGANISERS) {
      if (idOf(u.username)) continue;
      const p = placeById(u.place);
      const at = jitter(p.lat, p.lng, 250);
      db.prepare(
        `INSERT INTO users (username, name, password_hash, bio, phone, place_id, lat, lng, is_business, business_name, business_category,
           invite_code, invited_by, is_sample, payout_upi, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1, ?, ?)`
      ).run(u.username, u.name, hashPassword(SAMPLE_PASSWORD), u.bio, u.phone, p.id, at.lat, at.lng, u.biz[0], u.biz[1],
        makeInviteCode(u.username), idOf(u.by) ?? null, u.upi, hoursAgo(24 * 30));
    }
    for (const [title, category] of Object.entries(CATEGORY_OF)) {
      db.prepare("UPDATE posts SET extra = json_set(extra, '$.category', ?) WHERE type = 'event' AND title = ? AND json_extract(extra, '$.category') IS NULL").run(category, title);
    }
    const order = db.prepare(
      "INSERT INTO orders (post_id, user_id, subtotal, fee, total, method, status, payment_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, 'paid', ?, ?)"
    );
    const ticket = db.prepare(
      'INSERT INTO tickets (order_id, post_id, pass_type_id, night_id, user_id, names, code, admits, price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const scanIn = db.prepare('INSERT OR IGNORE INTO ticket_scans (ticket_id, night_id, scanned_by, at) VALUES (?, ?, ?, ?)');

    for (const e of TICKETED) {
      const host = idOf(e.by);
      if (!host) continue;
      if (e.upi) db.prepare('UPDATE users SET payout_upi = COALESCE(payout_upi, ?) WHERE id = ?').run(e.upi, host);
      const place = placeById(e.place);
      const pt = jitter(place.lat, place.lng, 600);
      const spec = e.nights === 'saturday' ? [[null, 18, 0, 1.5]] : e.nights;
      const nights = spec.map(([d, hh, mm, hours]) => {
        const starts = d === null ? nextDow(6, hh, mm) : istDay(d, hh, mm);
        return { starts_at: starts, ends_at: new Date(Date.parse(starts) + hours * 3600e3).toISOString() };
      });
      const next = nights.find((n) => Date.parse(n.ends_at) > now) || nights.at(-1);
      const extra = { style: 'event', ticketed: true, category: e.category, venue: e.venue, rules: e.rules, names_required: !!e.names, cover: e.cover };
      const created = now - e.ago * 3600e3;
      const postId = Number(
        db
          .prepare(
            `INSERT INTO posts (user_id, type, text, title, price, starts_at, extra, lat, lng, place_id, created_at)
             VALUES (?, 'event', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(host, e.text, e.title, Math.min(...e.passes.map((p) => p[2])), next.starts_at, JSON.stringify(extra), pt.lat, pt.lng, place.id, new Date(created).toISOString())
          .lastInsertRowid
      );
      for (const n of nights) {
        n.id = Number(db.prepare('INSERT INTO event_nights (post_id, starts_at, ends_at, capacity) VALUES (?, ?, ?, ?)').run(postId, n.starts_at, n.ends_at, e.capacity).lastInsertRowid);
      }
      const types = e.passes.map(([name, note, price, admits, qty, weight, season], i) => ({
        id: Number(db.prepare('INSERT INTO pass_types (post_id, name, note, price, admits, qty, season, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(postId, name, note, price, admits, qty, season ? 1 : 0, i).lastInsertRowid),
        name, price, admits, qty, weight, season: !!season,
      }));

      // One order per pass, bought some time between the event going up and its night.
      const sell = (type, night, buyer, names, beforeMs, method) => {
        const at = new Date(created + (Math.min(now, beforeMs) - created) * Math.sqrt(rng())).toISOString();
        const fee = type.price ? 15 : 0;
        const oid = Number(order.run(postId, buyer, type.price, fee, type.price + fee, type.price ? method || pickOne(PAY) : 'free', type.price ? 'test_seed' : null, at).lastInsertRowid);
        tickets++;
        return Number(ticket.run(oid, postId, type.id, night?.id ?? null, buyer, names, passCode(e.title, random), type.admits, type.price, at).lastInsertRowid);
      };
      // The crowd's passes are booked to the host, like box-office sales, so no
      // sample neighbour ends up holding hundreds of them.
      const seasonIds = [];
      const seasonType = types.find((t) => t.season);
      for (let i = 0; i < (e.season || 0); i++) seasonIds.push(sell(seasonType, null, host, guestNames(1), Date.parse(nights[0].starts_at)));

      if (e.mine) {
        const t = types.find((x) => x.name === e.mine.pass);
        const night = nights[e.mine.night];
        const at = new Date(now - 26 * 3600e3).toISOString();
        const fee = t.price ? 15 : 0;
        const oid = Number(order.run(postId, idOf('aarav'), t.price, fee, t.price + fee, e.mine.method, 'test_seed', at).lastInsertRowid);
        ticket.run(oid, postId, t.id, night.id, idOf('aarav'), e.mine.names, passCode(e.title, random), t.admits, t.price, at);
        tickets++;
      }

      nights.forEach((night, i) => {
        const start = Date.parse(night.starts_at);
        const sold = Object.fromEntries(types.map((t) => [t.id, 0]));
        let need = Math.round(e.fill[i] * e.capacity) - (e.season || 0) - (e.mine && e.mine.night === i ? types.find((x) => x.name === e.mine.pass).admits : 0);
        const ids = [];
        while (need > 0) {
          const fits = types.filter((t) => !t.season && (t.qty == null || sold[t.id] < t.qty) && t.admits <= need);
          if (!fits.length) break;
          let x = rng() * fits.reduce((a, t) => a + t.weight, 0);
          const t = fits.find((f) => (x -= f.weight) < 0) || fits.at(-1);
          ids.push(sell(t, night, host, guestNames(t.admits), start));
          sold[t.id]++;
          need -= t.admits;
        }
        // Who has come in so far: nearly everyone on a past night, a share of
        // tonight's once the gate is open.
        if (now < start - 30 * 60e3) return;
        const share = Date.parse(night.ends_at) <= now ? 0.93 : Math.min(0.9, (now - start + 30 * 60e3) / (3 * 3600e3));
        const window = Math.min(now - start + 30 * 60e3, 3 * 3600e3);
        for (const id of [...ids, ...seasonIds]) {
          if (rng() < share) scanIn.run(id, night.id, host, new Date(start - 30 * 60e3 + rng() * window).toISOString());
        }
      });
    }
  });
  console.log(`Seeded ${TICKETED.length} ticketed events with ${tickets} passes.`);
}

function reset() {
  tx(() => {
    for (const t of [
      'ticket_scans', 'tickets', 'orders', 'pass_types', 'event_nights',
      'case_jurors', 'cases', 'reports', 'flags', 'arrivals', 'mutes',
      'notifications', 'post_views', 'checkins', 'passes', 'rsvps', 'comments', 'likes', 'post_photos', 'vouches', 'visit_requests',
      'saved_searches', 'offer_claims', 'stamps', 'shop_recs', 'shop_items', 'posts', 'shops', 'otp_codes', 'group_members', 'community_groups', 'users',
    ]) {
      db.exec(`DELETE FROM ${t}`);
    }
  });
  // The simulator's clock goes back to the real time; the rule dials stay.
  db.exec("DELETE FROM settings WHERE key = 'clock_offset'");
  for (const f of fs.readdirSync(UPLOAD_DIR)) fs.rmSync(path.join(UPLOAD_DIR, f), { force: true });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--reset')) reset();
  if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    console.log('Database already has data. Use `npm run seed` to wipe and reseed.');
  } else {
    seed();
  }
}
