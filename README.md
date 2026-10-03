# neigh

**What's the word around you?** An invite-only, text-first social app for local life: short notes from neighbours, meetups, local news, rentals with no brokerage, and local businesses with no commission. It starts on your street and spreads across the city.

Built for Ahmedabad first. Your feed opens on **Navrangpura** (or wherever you live), and as you scroll past everything nearby it expands outward: 3 km, 6 km, 12 km, then the whole city. When you've seen it all, it tells you so. No endless reels.

## Run it

Needs **Node.js 22.13+** (it uses Node's built-in SQLite, so there's nothing native to compile).

```bash
npm install
npm run dev
```

Open http://localhost:5173 and tap **"Look around as a Navrangpura neighbour"** to explore as the sample user @aarav. The first run fills the database with sample neighbours, businesses, events, rentals and groups across Ahmedabad.

- Every sample account shares one password, `SAMPLE_PASSWORD` in [server/seed.js](server/seed.js), so you can log in as anyone (for example `riya.sings` or `kunalchai`).
- `npm run seed` wipes the database and reseeds it.
- **On your phone:** run `npm run dev`, then open the "Network" address Vite prints (same Wi-Fi). "Use my current location" needs HTTPS on phones, so pick a neighbourhood from the list instead when testing that way.

## The words

Twitter had tweets. neigh has its own vocabulary, all in [client/src/lib/words.js](client/src/lib/words.js) so it's one edit to rename:

| Word | Means | What's different |
| --- | --- | --- |
| **Neigh** | A post: short text (300 characters), optionally a photo or a meetup, rental or offer attached | Text first, like early Twitter |
| **Nod** | Like | A quiet “I hear you”. The icon nods. |
| **Chime in** | Reply | |
| **Pass on** | Share | Carries the neigh into *your* neighbourhood's feed, credited to you. Every neigh shows how far it has **travelled**. |
| **Key** | Invite | Sign-up is by key only; each member holds 5 (`INVITE_LIMIT`). The opening page is a street of homes (day in light mode, night in dark); the key is checked as it's typed, and one that fits opens every home. |

## What's in it

| Idea | How it works |
| --- | --- |
| **Radius-based feed** | Your neighbourhood first (1.2 km). Scroll past the end and it widens: 3 km, 6 km, 12 km, the whole city, with a divider naming the neighbourhoods it's adding. A neigh passed on by a neighbour reaches you at *their* distance, so word travels. |
| **Search** | On the home page, in one bar with the neighbourhood picker. Before you type it shows what's around (shops open now, meetups this week, homes, things); results come grouped as shops, meetups, groups, people, neighs and listings. |
| **Meetups (munch-style)** | *Casual meets* are small get-togethers in public places: pay your own way, first-timers welcome, and a “how to find us” note so walking in alone is easy. They can repeat (“every Friday”, “every 2nd Sunday”), take Going/Maybe RSVPs with a spot limit, keep the exact venue for people going, and have an “I'm here” check-in. Attendee lists mark first-timers so hosts can say hello. Add to calendar included. |
| **Standing** | Modelled on Google Maps Local Guides: points for useful things (news 10, hosting 15, showing up 10, keys used 20…), levels from Newcomer to Legend, badges, and impact (“neighbours reached”, “word travelled”). |
| **Profile** | A neighbour card, not a photo grid: a **Now** line, standing, badges, what they're **up to** next, and a **Lately** timeline of posts, passes, meets they showed up to, and groups. |
| **Market** | Its own tab, opening on Shops, then Homes and Things. Homes and things can also be seen on a map. |
| **Market: homes** | Rentals as a spec sheet (deposit, water, power backup, parking…), a fair-rent range from recent listings nearby, and alerts for new matches. Owners offer visit times; the exact address is shared only once a visit is accepted. Anyone with more than 3 homes up is shown as an agent, neighbours can vouch for an owner, and listings come down after 3 weeks unless confirmed. Owners can list with just a phone number (no key), which gives them the Market only. |
| **Market: things** | Second-hand, free and swap. Photos first, condition and flaws up front, a 24-hour hold with no payment in the app, and a suggested public spot halfway for the handover. |
| **Shops** | A free page for every local business: hours, menu, recommendations instead of star ratings, and offers and drops claimed with a code at the counter. No commission. An optional Shop Plus plan (currently a free 30-day trial; payments aren't wired up) adds unlimited offers, a daily Spotlight and detailed insights. |
| **Its own look** | A custom icon set with small motions (the nod nods, the pass-on arc draws itself, tab icons animate), rolling counters, iOS-style controls, light and dark. No emoji in the interface. |
| **Privacy** | Picking a neighbourhood places you at a fuzzed spot within it, never your address. Exact pins only when you drop one (a venue or a flat). |

Seeded contacts are marked as samples, so their WhatsApp and Call buttons explain themselves instead of dialling a real number.

## The simulator

A development-only page with two modes, switched at the top left. **People and rules** tests how location, pass on and moderation behave across a whole city, before real people do. **Businesses** models every local business in a city under neigh's plan for them. Start the app with `npm run dev` and open **http://localhost:5173/sim.html** in a wide browser window (there is also a Simulator button under the phone frame).

- **The city:** the real map of Ahmedabad with a crowd of simulated people (1,000 by default; change the number in the City tab), denser in the middle. Every neighbourhood has a circle for its range; the selected person has their home zone and the rings their feed reaches.
- **Move people:** drag the selected person anywhere and let go, or switch to Trip and click the map to send them there on foot, by scooter or by car. Click any dot to pick up a second person and drag them too.
- **See why:** each move lists the steps the app took (the reading, the distances, the margin test, the wait, the switch) and what changed in their feed. The real app runs beside the map, signed in as that person, and reloads when something changes what they see.
- **A neigh:** pick one to see where it stands in each neighbourhood, then have residents pass it on, say "not for here", or report it, and let a jury vote.
- **The rules:** one switch between today's rules and the new ones, and a dial for every number (home zone, switch margin, wait, passes needed, reports to hide, days between home moves, the size of each neighbourhood's circle…). The five feed rings can be typed in at the top of the Rules tab. Changes apply at once, in the simulator and in the app.
- **Time:** the clock can jump ahead to test waits, and "Let the city run" has people travel, post and pass on by themselves.

Simulated people live in the same database as the sample data and are removed from the City tab. From the browser console, `__sim.move(lat, lng)`, `__sim.trip(lat, lng)` and `__sim.pick(id)` do the same things as the mouse.

### The rules it tests

| | Today's rules (`old`) | New rules (`new`) |
| --- | --- | --- |
| **Feed** | Always starts from home | Follows where you are: home, your work or study place, or the neighbourhood you're visiting |
| **Switching** | By hand ("look around") | Automatic, when another neighbourhood's centre is clearly closer (300 m), has stayed so for 2 minutes, and you're not moving fast |
| **Posting** | Any neighbourhood in the city | From home, work, or where you verifiably are; not at all outside the city |
| **Pass on** | One pass carries a neigh to the passer's neighbourhood | A pass is a vote for your home neighbourhood; the neigh arrives when enough residents pass it on (2 to 8, by size) within 48 hours |
| **Moving home** | Any time | A free correction in the first week, then once every 60 days, with a week of settling in |

Reports, the local jury, strikes and mutes work under both. The numbers are the defaults; all of them are dials in `server/rules.js`. The logic is in `server/zone.js` (where someone is), `server/passon.js`, `server/posting.js`, `server/moves.js` and `server/moderation.js`, and the simulator calls exactly those functions.

Outside development the app stays on today's rules until `RULES_MODEL=new` is set.

### Businesses

A model of a whole city's local businesses and what neigh would earn from them. It runs in the browser, needs no server, and gives the same result every time for the same settings.

- **The cities:** Ahmedabad, Bengaluru and Chennai, each with its own neighbourhoods, kind of area (old market, IT corridor, student area, upscale, working class…), mix of shops, local names, festival calendar and weather. Bengaluru adopts apps faster and orders in more; Chennai is more loyal to its regular shops; Ahmedabad hunts for a deal.
- **The businesses:** 32 kinds, from tea stalls, messes and kiranas to gyms, salons, tailors, clinics and saree shops, at realistic numbers per 10,000 residents. Many have no GSTIN; they can still join and pay, most often per visit.
- **The plan it tests:** a free page and free offers within 1.2 km; Boost for ₹29, ₹59 or ₹149 a day to reach further; pay per visit at ₹10 with a weekly cap; Shop Plus for ₹299 a month with ₹100 of credit. One post in 8 can be promoted, a person sees the same shop at most twice, and a boost stops if more than 10% hide it. Stamp cards are left out.
- **Time:** run a week, a month or six months. Owners try a plan, keep it if it pays and stop if it doesn't. Every number is per week, with what the shops got back for each rupee.
- **Look closer:** click a neighbourhood for its shops, or a dot for one shop, its reach and its weekly history, and try any plan on it.
- **Settings:** every number is editable, including the neighbourhood circle and the free, near, far and city reach, the prices, feed limits, how people and owners behave, each city's profile, and the tables of kinds of business and kinds of area. Settings are kept in the browser.

All the numbers are starting guesses to test against, not research. Bengaluru and Chennai neighbourhood positions are approximate. The model is in `client/src/sim/biz/`.

## Project layout

```
server/            Express API + SQLite (node:sqlite)
  index.js         app setup, static hosting of the built client
  db.js            schema
  places.js        Ahmedabad neighbourhoods + the ring radii (RINGS)
  queries.js       feed-by-ring and post queries
  routes/          auth & invites, posts, groups, users, market, shops, search
  seed.js          sample data           create-admin.js   first real account
  sample-art.js    illustrated stand-ins for photos in the sample data
client/src/        React (Vite) mobile-first web app
  pages/           Feed, Market, Search, Compose, Listing, Shop pages, Profile, …
  components/      NeighCard (all card types), Market and Offer cards, PlacePicker, …
data/              database + uploaded photos (created on first run; back this up)
```

To add neighbourhoods or another city, edit `PLACES`, `CITY` and `RINGS` in [server/places.js](server/places.js).

## Going live

```bash
npm run build          # builds the web app into dist/
npm start              # serves API + app on $PORT (default 4000)
npm run create-admin -- --username you --name "Your Name" --place navrangpura
```

Production starts with an **empty** database and no demo login. `create-admin` makes your account (admins have unlimited invites) and prints your invite link. Send it to your first neighbours.

| Env var | Purpose |
| --- | --- |
| `PORT` | Port to listen on (default 4000) |
| `AUTH_SECRET` | Secret for signing logins. Set it in production; otherwise one is generated into `data/.secret`. |
| `DATA_DIR` | Where the database and uploads live (default `./data`). Put it on a persistent disk. |
| `INVITE_LIMIT` | Invites per member (default 5) |
| `APP_NAME` | Display name (default `neigh`) |
| `SEED_SAMPLE_DATA=true` | Seed sample data on an empty database in production (for a demo deployment) |
| `DEMO_LOGIN=true` | Show the one-tap demo login (a password-free login as @aarav, so demos only) |
| `RULES_MODEL` | `old` (default) or `new`: which location and pass-on rules the app runs. See "The simulator". |
| `SMS_WEBHOOK_URL` | Where to POST `{ to, message }` to send sign-in codes by SMS. Needed for owners to sign up by phone; without it, phone sign-in is off in production (in development the code is shown on screen). |

**Map tiles:** the maps use the public OpenStreetMap tile server, which is fine for development and a small pilot. Before real traffic, switch to a tile provider (MapTiler, Stadia Maps, or self-hosted). It's one URL in [client/src/lib/map.js](client/src/lib/map.js).

## Not built yet

These are the natural next steps before a public launch:

- **Trust and safety:** report and block, moderation queue, and rate limiting
- **Payments** for Shop Plus (it's a free trial for now)
- **Push notifications** (the activity feed exists; it needs a web-push or native channel)
- **Direct messages** (today, people reach each other via comments or the WhatsApp/Call buttons)
- **Native apps.** This is a mobile-first web app you can "Add to Home Screen"; React Native/Expo can reuse the same API.
- **Gujarati and Hindi**, and more cities
- Photo storage on a CDN (uploads currently live on the server's disk)
