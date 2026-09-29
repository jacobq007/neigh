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

### In Expo Go

The [mobile/](mobile) folder is a small Expo app that shows neigh full-screen inside [Expo Go](https://expo.dev/go). WhatsApp, Call and other outside links open in their own apps, and Android's back button steps back through pages.

```bash
cd mobile && npm install     # once
npm run dev                  # terminal 1, in the project folder: starts neigh
npm run mobile               # terminal 2, in the project folder: prints a QR code
```

Scan the QR code with Expo Go (Android) or the Camera app (iPhone). Your phone and computer need to be on the same Wi-Fi. The app finds your computer's address from Expo and loads neigh from port 5173. To load it from somewhere else, such as a deployed server, start it with `EXPO_PUBLIC_WEB_URL=https://your-server npm run mobile`.

If the phone says it can't reach neigh, check that `npm run dev` is still running and that your computer's firewall lets Node.js accept connections on private networks. As in a phone's browser, "Use my current location" needs HTTPS, so pick a neighbourhood from the list.

## The words

Twitter had tweets. neigh has its own vocabulary, all in [client/src/lib/words.js](client/src/lib/words.js) so it's one edit to rename:

| Word | Means | What's different |
| --- | --- | --- |
| **Neigh** | A post: short text (300 characters), optionally a photo or a meetup, rental or offer attached | Text first, like early Twitter |
| **Nod** | Like | A quiet “I hear you”. The icon nods. |
| **Chime in** | Reply | |
| **Pass on** | Share | Carries the neigh into *your* neighbourhood's feed, credited to you. Every neigh shows how far it has **travelled**. |
| **Key** | Invite | Sign-up is by key only; each member holds 5 (`INVITE_LIMIT`). |

## What's in it

| Idea | How it works |
| --- | --- |
| **Radius-based feed** | Your neighbourhood first (1.2 km). Scroll past the end and it widens: 3 km, 6 km, 12 km, the whole city, with a divider naming the neighbourhoods it's adding. A neigh passed on by a neighbour reaches you at *their* distance, so word travels. The map works the same way. |
| **Meetups (munch-style)** | *Casual meets* are small get-togethers in public places: pay your own way, first-timers welcome, and a “how to find us” note so walking in alone is easy. They can repeat (“every Friday”, “every 2nd Sunday”), take Going/Maybe RSVPs with a spot limit, keep the exact venue for people going, and have an “I'm here” check-in. Attendee lists mark first-timers so hosts can say hello. Add to calendar included. |
| **Standing** | Modelled on Google Maps Local Guides: points for useful things (news 10, hosting 15, showing up 10, keys used 20…), levels from Newcomer to Legend, badges, and impact (“neighbours reached”, “word travelled”). |
| **Profile** | A neighbour card, not a photo grid: a **Now** line, standing, badges, what they're **up to** next, and a **Lately** timeline of posts, passes, meets they showed up to, and groups. |
| **No middlemen** | Rentals and offers get **WhatsApp** and **Call** buttons straight to the owner: no brokerage, no commission. Phone numbers only appear on those. |
| **Its own look** | A custom icon set with small motions (the nod nods, the pass-on arc draws itself, tab icons animate), rolling counters, iOS-style controls, light and dark. No emoji in the interface. |
| **Privacy** | Picking a neighbourhood places you at a fuzzed spot within it, never your address. Exact pins only when you drop one (a venue or a flat). |

Seeded contacts are marked as samples, so their WhatsApp and Call buttons explain themselves instead of dialling a real number.

## Project layout

```
server/            Express API + SQLite (node:sqlite)
  index.js         app setup, static hosting of the built client
  db.js            schema
  places.js        Ahmedabad neighbourhoods + the ring radii (RINGS)
  queries.js       feed-by-ring, map, and post queries
  routes/          auth & invites, posts, groups, users
  seed.js          sample data           create-admin.js   first real account
client/src/        React (Vite) mobile-first web app
  pages/           Feed, Map, Create, Groups, Profile, Invite, Join, …
  components/      PostCard (all card types), PlacePicker, …
mobile/            Expo app that opens neigh in Expo Go (a WebView)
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

**Map tiles:** the maps use the public OpenStreetMap tile server, which is fine for development and a small pilot. Before real traffic, switch to a tile provider (MapTiler, Stadia Maps, or self-hosted). It's one URL in [client/src/lib/map.js](client/src/lib/map.js).

## Not built yet

These are the natural next steps before a public launch:

- **Trust and safety:** report and block, moderation queue, rate limiting, and phone-number OTP verification at sign-up
- **Push notifications** (the activity feed exists; it needs a web-push or native channel)
- **Direct messages** (today, people reach each other via comments or the WhatsApp/Call buttons)
- **Native apps.** This is a mobile-first web app you can "Add to Home Screen"; React Native/Expo can reuse the same API.
- **Gujarati and Hindi**, and more cities
- Photo storage on a CDN (uploads currently live on the server's disk)
