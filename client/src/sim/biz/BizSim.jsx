// The businesses simulator: a whole city's local businesses, run week by
// week under neigh's plan for shops. Every number it uses can be changed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Segmented, Tabs } from '../../components/ui.jsx';
import BizChart, { rupees } from './BizChart.jsx';
import BizMap, { PLAN_COLOR } from './BizMap.jsx';
import { AREA_TYPES, CATEGORIES } from './categories.js';
import { CITIES, CITY_KEYS, MONTHS } from './cities.js';
import { DEFAULTS, PAID, PLAN_LABEL, WEATHER, activeCategories, areaOf, breakdown, buildWorld, categoryOf, conditions, forcePlan, labelOf, measure, merge, profileOf, runWeek, tally } from './model.js';

const SETTINGS_KEY = 'neigh.biz.settings.v1';
const CITY_KEY = 'neigh.biz.city';
const load = (key, fallback) => {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
function setPath(obj, path, value) {
  const [k, ...rest] = path.split('.');
  return { ...obj, [k]: rest.length ? setPath(obj[k] || {}, rest.join('.'), value) : value };
}

const pct = (n, d = 0) => `${(n * 100).toFixed(d)}%`;
const num = (n) => Math.round(n).toLocaleString('en-IN');
const monthName = (m) => MONTHS[(m - 1 + 12) % 12];

// Every dial: path, label, unit, min, max, step, what it means, and whether
// the city has to be rebuilt for it to take effect.
function fieldsFor(cityKey) {
  const c = `cities.${cityKey}`;
  return [
    {
      group: 'Circles',
      note: 'The main neighbourhood circles, and the circles a shop’s offer can reach.',
      items: [
        ['radii.place', 'Neighbourhood circle', 'km', 0.4, 4, 0.1, 'How far each neighbourhood reaches from its centre. Shops are placed inside it.', true],
        ['radii.free', 'Free reach', 'km', 0.3, 5, 0.1, 'How far a shop’s offers go for free.'],
        ['radii.near', 'Boost: near', 'km', 1, 12, 0.5, 'The first paid circle.'],
        ['radii.far', 'Boost: further', 'km', 2, 25, 0.5, 'The second paid circle.'],
        ['radii.city', 'Boost: whole city', 'km', 5, 40, 1, 'The widest paid circle.'],
      ],
    },
    {
      group: 'Prices',
      items: [
        ['prices.near', 'Boost near, a day', '₹', 0, 500, 1, ''],
        ['prices.far', 'Boost further, a day', '₹', 0, 1000, 1, ''],
        ['prices.city', 'Boost the whole city, a day', '₹', 0, 3000, 5, ''],
        ['prices.viewsNear', 'Views a near boost day buys', 'views', 50, 5000, 50, 'At most; fewer when the slots are full.'],
        ['prices.viewsFar', 'Views a further boost day buys', 'views', 50, 10000, 50, ''],
        ['prices.viewsCity', 'Views a whole-city boost day buys', 'views', 50, 30000, 100, ''],
        ['prices.visit', 'Pay per visit, a visit', '₹', 0, 200, 1, 'Charged when a neighbour uses the offer’s code at the counter.'],
        ['prices.visitViews', 'Most views a pay-per-visit offer gets in a week', 'views', 100, 20000, 100, 'Keeps pay per visit from taking slots a boost would pay more for.'],
        ['prices.plus', 'Shop Plus, a month', '₹', 0, 3000, 10, ''],
        ['prices.plusCredit', 'Boost credit in Shop Plus', '₹', 0, 1000, 10, 'Used as a near boost.'],
        ['prices.freeOffers', 'Free offers a month', '', 0, 10, 1, ''],
        ['prices.plusOffers', 'Shop Plus offers a month', '', 0, 30, 1, ''],
      ],
    },
    {
      group: 'Feed limits',
      items: [
        ['feed.slotEvery', 'One promoted post in every', 'posts', 3, 30, 1, 'Caps how much of a feed can be paid for.'],
        ['feed.freqCap', 'Times one neighbour sees a promoted post', '', 1, 6, 1, ''],
        ['feed.hideStop', 'Stop a boost when this share hides it', '%', 1, 50, 1, 'And refund the rest.'],
        ['feed.organicSee', 'Neighbours nearby who see a free offer', '%', 5, 100, 5, ''],
        ['feed.passShare', 'Neighbours further out who get it passed on', '%', 0, 50, 1, ''],
      ],
    },
    {
      group: 'People',
      items: [
        ['people.adoption', 'Residents on neigh', '%', 0.1, 60, 0.1, 'Before the city and the area change it.', true],
        ['people.weeklyActive', 'Members who open it in a week', '%', 5, 100, 5, ''],
        ['people.sessions', 'Times they open it in a week', '', 1, 30, 1, ''],
        ['people.items', 'Posts they scroll past each time', '', 5, 100, 5, ''],
      ],
    },
    {
      group: 'Shop owners',
      items: [
        ['owners.joinRate', 'Join neigh in a week (of the ready)', '%', 0, 20, 0.5, ''],
        ['owners.trialRate', 'Try paying in a week (of those on neigh)', '%', 0, 40, 0.5, ''],
        ['owners.boostDays', 'Days a week a boost runs', 'days', 1, 7, 1, ''],
        ['owners.stopRoi', 'Stop if each ₹1 brings back less than', '₹', 0, 5, 0.1, 'Checked every four weeks.'],
        ['owners.minVisits', 'Stop if new customers in four weeks are fewer than', '', 0, 50, 1, ''],
        ['owners.growRoi', 'Spend more if each ₹1 brings back over', '₹', 1, 20, 0.5, ''],
        ['owners.informalPerVisit', 'Shops without a GSTIN who pick pay per visit', '%', 0, 100, 5, 'Nothing up front suits small traders.'],
      ],
    },
    {
      group: 'What happens to an offer',
      items: [
        ['engage.claim', 'Neighbours who claim an offer they see', '%', 0.05, 10, 0.05, 'Before the kind of shop, distance, season and city change it.'],
        ['engage.redeem', 'Claims used at the counter', '%', 5, 100, 1, ''],
        ['engage.incremental', 'Of those visits, new business', '%', 5, 100, 5, 'The rest would have come anyway.'],
        ['engage.repeat', 'New customers who come back that month', '%', 0, 100, 5, ''],
        ['engage.hide', 'Neighbours who hide a promoted post', '%', 0, 10, 0.1, ''],
      ],
    },
    {
      group: `${CITIES[cityKey].name}`,
      note: CITIES[cityKey].about,
      items: [
        [`${c}.adoption`, 'How app-ready people here are', '×', 0.2, 3, 0.05, '', true],
        [`${c}.cost`, 'Prices and spend', '×', 0.4, 3, 0.05, ''],
        [`${c}.deals`, 'Taste for deals', '×', 0.3, 2, 0.05, ''],
        [`${c}.delivery`, 'Food already ordered on delivery apps', '', 0, 1, 0.05, 'Offers from food places land less.'],
        [`${c}.traffic`, 'How far people will travel', '×', 0.3, 1.5, 0.05, 'Traffic keeps people closer.'],
        [`${c}.loyalty`, 'Loyalty to the shops they already use', '×', 0.5, 2, 0.05, 'Higher: new shops win fewer people over.'],
      ],
    },
    {
      group: 'The simulation',
      items: [
        ['world.scale', 'Residents, compared with the usual', '%', 10, 300, 10, 'Fewer residents make a smaller, faster city.', true],
        ['world.seed', 'Random seed', '', 1, 999, 1, 'The same seed builds the same city.', true],
      ],
    },
  ];
}

function Dial({ field, settings, onChange }) {
  const [path, label, unit, min, max, step, help] = field;
  const value = getPath(settings, path);
  const def = getPath(DEFAULTS, path);
  const set = (v) => onChange(path, Number(v), field[7]);
  return (
    <label className="sim-dial biz-dial">
      <span>
        {label}
        <b>
          <input type="number" className="biz-num" value={value} min={min} max={max} step={step} onChange={(e) => set(e.target.value)} aria-label={label} />
          {unit && unit !== '₹' ? ` ${unit}` : ''}
        </b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(e.target.value)} />
      {(help || value !== def) && (
        <small>
          {help}
          {value !== def ? ` Default: ${def}${unit && unit !== '₹' ? ` ${unit}` : ''}.` : ''}
          {field[7] ? ' Rebuilds the city.' : ''}
        </small>
      )}
    </label>
  );
}

// ── Panels ────────────────────────────────────────────────────────────

function Overview({ world, settings, onPickBiz, onPickPlace }) {
  const [allKinds, setAllKinds] = useState(false);
  const last = world.history.at(-1);
  const t = tally(world);
  const cond = conditions(world, settings);
  const kinds = breakdown(world, 'cat').sort((a, b) => b.revenue - a.revenue || b.total - a.total);
  const places = breakdown(world, 'place').sort((a, b) => b.revenue - a.revenue || b.total - a.total);
  const members = world.places.reduce((s, p) => s + p.members, 0);
  const residents = world.places.reduce((s, p) => s + p.residents, 0);

  const insights = [];
  if (last) {
    if (last.fill < 0.6)
      insights.push(
        `Promoted slots are sold out: paying shops got ${pct(last.fill)} of the reach they asked for, and were refunded the rest. More neighbours on neigh, more promoted slots per feed, fewer paying shops or higher prices would balance it.`
      );
    const per = (k) => (last.viewsBy?.[k] ? (last.revenue[k] / last.viewsBy[k]) * 1000 : null);
    if (per('visit') != null && per('boost') != null && per('visit') < per('boost') / 3)
      insights.push(
        `Pay per visit earns ${rupees(per('visit'))} for every 1,000 views it uses, against ${rupees(per('boost'))} for a boost: at ${rupees(settings.prices.visit)} a visit it sells feed space cheaply. A higher fee per visit, or fewer views for it each week, would fix that.`
      );
    if (last.roi != null && last.roi < 1) insights.push('Paying shops lose money on average: each ₹1 brings back less than ₹1. Expect many to stop.');
    if (last.roi != null && last.roi > 5) insights.push(`Paying shops do very well: each ₹1 brings back ₹${last.roi.toFixed(1)}. There may be room to charge more.`);
    if (t.informal.on > 0) insights.push(`${num(t.informal.on)} shops without a GSTIN are on neigh, and ${num(t.informal.paying)} of them pay. Nothing in the plan needs a GSTIN.`);
  }

  return (
    <div className="sim-explain">
      <section>
        <h3>
          {CITIES[world.cityKey].name} <span>Week {world.week} · {monthName(cond.month)}</span>
        </h3>
        <p className="sim-note">
          {cond.season ? `${cond.season.label}. ` : ''}Weather: {cond.weather.label.toLowerCase()}. Footfall ×{cond.footfall.toFixed(2)}. {num(residents)} residents in {world.places.length} neighbourhoods, {num(members)} on neigh ({pct(members / residents, 1)}).
        </p>
        <div className="biz-tiles">
          <div className="biz-tile main">
            <span>neigh earned last week</span>
            <strong>{last ? rupees(last.total) : '—'}</strong>
            <small>{last ? `about ${rupees(last.total * 4.345)} a month at this pace` : 'Run a week to start'}</small>
          </div>
          <div className="biz-tile">
            <span>Businesses on neigh</span>
            <strong>{num(t.on)}</strong>
            <small>
              of {num(t.total)} ({pct(t.on / t.total, 1)})
            </small>
          </div>
          <div className="biz-tile">
            <span>Paying</span>
            <strong>{num(t.paying)}</strong>
            <small>
              {num(t.counts.boost)} boost · {num(t.counts.visit)} per visit · {num(t.counts.plus)} Plus
            </small>
          </div>
          <div className="biz-tile">
            <span>Each ₹1 a shop spends brings back</span>
            <strong>{last?.roi != null ? `₹${last.roi.toFixed(1)}` : '—'}</strong>
            <small>for paying shops, last week</small>
          </div>
          <div className="biz-tile">
            <span>Visits sent to shops</span>
            <strong>{last ? num(last.visits.free + last.visits.paid) : '—'}</strong>
            <small>{last ? `${num(last.visits.paid)} from paid reach` : ''}</small>
          </div>
          <div className="biz-tile">
            <span>Promoted slots filled</span>
            <strong>{last ? pct(last.promotedShare, 1) : '—'}</strong>
            <small>{last ? `of what neighbours scroll past; shops got ${pct(last.fill)} of what they asked for` : ''}</small>
          </div>
        </div>
        {insights.length > 0 && (
          <ul className="biz-insights">
            {insights.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>What neigh earns each week</h3>
        <BizChart history={world.history} monthName={monthName} />
        {last && (
          <div className="biz-table-wrap">
            <table className="biz-table">
              <thead>
                <tr>
                  <th>Last week</th>
                  <th>Paying shops</th>
                  <th>Views given</th>
                  <th>Earned</th>
                  <th title="What 1,000 promoted views earned neigh">₹ per 1,000 views</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['boost', 'Boost'],
                  ['visit', 'Pay per visit'],
                  ['plus', 'Shop Plus'],
                ].map(([k, label]) => (
                  <tr key={k}>
                    <td>{label}</td>
                    <td>{num(t.counts[k])}</td>
                    <td>{num(last.viewsBy?.[k] || 0)}</td>
                    <td>{rupees(last.revenue[k])}</td>
                    <td>{last.viewsBy?.[k] ? rupees((last.revenue[k] / last.viewsBy[k]) * 1000) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section>
        <h3>
          By kind of business <span>last week</span>
        </h3>
        <div className="biz-table-wrap">
          <table className="biz-table">
            <thead>
              <tr>
                <th>Kind</th>
                <th>Shops</th>
                <th title="Share without a GSTIN">No GSTIN</th>
                <th>On neigh</th>
                <th>Paying</th>
                <th>₹ to neigh</th>
                <th>Visits</th>
                <th title="What each ₹1 spent brought back">₹1 →</th>
              </tr>
            </thead>
            <tbody>
              {(allKinds ? kinds : kinds.slice(0, 12)).map((r) => (
                <tr key={r.key}>
                  <td>{labelOf(world.cityKey, r.key)}</td>
                  <td>{num(r.total)}</td>
                  <td>{pct(1 - r.gst / r.total)}</td>
                  <td>{num(r.on)}</td>
                  <td>{num(r.paying)}</td>
                  <td>{rupees(r.revenue)}</td>
                  <td>{num(r.visits)}</td>
                  <td>{r.roi != null ? r.roi.toFixed(1) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {kinds.length > 12 && (
          <button type="button" className="sim-link" onClick={() => setAllKinds(!allKinds)}>
            {allKinds ? 'Show fewer' : `Show all ${kinds.length} kinds`}
          </button>
        )}
      </section>
      <section>
        <h3>
          By neighbourhood <span>tap one</span>
        </h3>
        <div className="biz-table-wrap">
          <table className="biz-table">
            <thead>
              <tr>
                <th>Neighbourhood</th>
                <th>Kind of area</th>
                <th>Shops</th>
                <th>On neigh</th>
                <th>Paying</th>
                <th>₹ to neigh</th>
              </tr>
            </thead>
            <tbody>
              {places.map((r) => {
                const p = world.places[r.key];
                return (
                  <tr key={r.key} className="biz-row" onClick={() => onPickPlace(r.key)}>
                    <td>{p.name}</td>
                    <td>{p.area}</td>
                    <td>{num(r.total)}</td>
                    <td>{num(r.on)}</td>
                    <td>{num(r.paying)}</td>
                    <td>{rupees(r.revenue)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h3>What happened</h3>
        <EventLog world={world} onPickBiz={onPickBiz} />
      </section>
    </div>
  );
}

function EventLog({ world, onPickBiz }) {
  if (!world.log.length) return <p className="sim-note">Joins, first payments, stops and growth show here as weeks run.</p>;
  const doing = { boost: 'boosting', visit: 'paying per visit', plus: 'Shop Plus' };
  const say = (e) => {
    const b = world.biz[e.id];
    const what =
      e.kind === 'join'
        ? 'joined neigh'
        : e.kind === 'start'
          ? `started ${doing[e.plan]}`
          : e.kind === 'stop'
            ? `stopped ${doing[e.plan]}: ${e.why === 'few' ? 'too few new customers' : `each ₹1 brought back ₹${e.roi.toFixed(2)}`}`
            : e.kind === 'grow'
              ? `put more into ${doing[e.plan]} (₹1 brought back ₹${e.roi.toFixed(1)})`
              : 'had a boost stopped: too many neighbours hid it';
    return { b, what };
  };
  return (
    <div className="sim-log biz-log">
      {world.log.slice(0, 60).map((e, i) => {
        const { b, what } = say(e);
        return (
          <button type="button" key={`${e.week}-${e.id}-${i}`} className="sim-log-row" onClick={() => onPickBiz(e.id)}>
            <span className="sim-log-time">wk {e.week}</span>
            <span>
              <strong>{b.name}</strong> ({labelOf(world.cityKey, b.cat).toLowerCase()}, {world.places[b.place].name}) {what}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function AreaPanel({ world, place, onPickBiz, onPickPlace }) {
  const [kind, setKind] = useState('');
  if (place == null)
    return (
      <div className="sim-explain">
        <p className="sim-empty">Click a neighbourhood’s name on the map, or pick one here.</p>
        <select className="biz-select" value="" onChange={(e) => onPickPlace(Number(e.target.value))} aria-label="Neighbourhood">
          <option value="">Choose a neighbourhood</option>
          {world.places.map((p) => (
            <option key={p.idx} value={p.idx}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
    );
  const p = world.places[place];
  const here = world.biz.filter((b) => b.place === place);
  const kinds = new Map();
  for (const b of here) {
    const k = kinds.get(b.cat) || kinds.set(b.cat, { all: 0, gst: 0, on: 0, paying: 0 }).get(b.cat);
    k.all++;
    if (b.gst) k.gst++;
    if (b.plan !== 'off') k.on++;
    if (PAID.has(b.plan)) k.paying++;
  }
  const list = here
    .filter((b) => !kind || b.cat === kind)
    .sort((a, b) => (b.last?.spend || 0) - (a.last?.spend || 0) || (a.plan === 'off') - (b.plan === 'off'))
    .slice(0, 80);
  const t = tally(world, (b) => b.place === place);
  return (
    <div className="sim-explain">
      <section>
        <select className="biz-select" value={place} onChange={(e) => onPickPlace(Number(e.target.value))} aria-label="Neighbourhood">
          {world.places.map((x) => (
            <option key={x.idx} value={x.idx}>
              {x.name}
            </option>
          ))}
        </select>
        <h3>
          {p.name} <span>{p.area}</span>
        </h3>
        <p className="sim-note">
          {num(p.residents)} residents, {num(p.members)} on neigh. {num(here.length)} businesses: {num(t.informal.all)} without a GSTIN, {num(t.on)} on neigh, {num(t.paying)} paying.
        </p>
      </section>
      <section>
        <h3>Every kind of business here</h3>
        <div className="biz-kinds">
          {[...kinds.entries()]
            .sort((a, b) => b[1].all - a[1].all)
            .map(([key, k]) => (
              <button type="button" key={key} className={`biz-kind${kind === key ? ' on' : ''}`} onClick={() => setKind(kind === key ? '' : key)}>
                <strong>{labelOf(world.cityKey, key)}</strong>
                <span>
                  {k.all} · {k.all - k.gst} no GSTIN · {k.on} on neigh{k.paying ? ` · ${k.paying} paying` : ''}
                </span>
              </button>
            ))}
        </div>
      </section>
      <section>
        <h3>
          {kind ? labelOf(world.cityKey, kind) : 'Businesses'} <span>{list.length < here.length ? `top ${list.length}` : ''}</span>
        </h3>
        <div className="biz-list">
          {list.map((b) => (
            <button type="button" key={b.id} className="biz-item" onClick={() => onPickBiz(b.id)}>
              <i style={{ background: PLAN_COLOR[b.plan] }} />
              <span>
                <strong>{b.name}</strong>
                <small>
                  {labelOf(world.cityKey, b.cat)} · {b.gst ? 'GSTIN' : 'no GSTIN'} · {PLAN_LABEL[b.plan]}
                </small>
              </span>
              <b>{b.last?.spend ? rupees(b.last.spend) : ''}</b>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function BusinessPanel({ world, settings, id, onForce }) {
  if (id == null) return <p className="sim-empty">Click any dot on the map to see that business.</p>;
  const b = world.biz[id];
  const c = categoryOf(b.cat, settings);
  const prof = profileOf(world.cityKey, settings);
  const ticket = c.ticket * b.spend * prof.cost;
  const r = settings.radii;
  const plans = [
    ['off', 'Not on neigh'],
    ['free', 'Free only'],
    ['boost', 'Boost'],
    ['visit', 'Pay per visit'],
    ['plus', 'Shop Plus'],
  ];
  return (
    <div className="sim-explain">
      <section>
        <h3>
          {b.name} <span>{world.places[b.place].name}</span>
        </h3>
        <p className="sim-note">
          {labelOf(world.cityKey, b.cat)} · {b.gst ? 'registered for GST' : 'no GSTIN, and that’s fine'} · about {rupees(ticket)} a visit, keeps {pct(c.margin)} · people come from up to {(c.travel * prof.traffic).toFixed(1)} km.
          Owner’s readiness for an app like neigh: {pct(b.readiness)}.
        </p>
        <div className="biz-plan">
          <i style={{ background: PLAN_COLOR[b.plan] }} />
          <strong>{PLAN_LABEL[b.plan]}</strong>
          <span>
            {b.plan === 'boost' && `${r[b.radius]} km, ${b.days} days a week`}
            {b.plan === 'visit' && `up to ${rupees(b.cap)} a week, out to ${r[b.radius]} km`}
            {b.plan === 'plus' && `credit used within ${r.near} km`}
            {b.forced ? ' · set by you' : ''}
            {b.quit ? ` · stopped paying ${b.quit} time${b.quit > 1 ? 's' : ''}` : ''}
          </span>
        </div>
        <p className="sim-note">
          Neighbours on neigh it can reach: {num(b.reach[0])} within {r.free} km (free), {num(b.reach[1])} within {r.near} km, {num(b.reach[2])} within {r.far} km, {num(b.reach[3])} within {r.city} km.
        </p>
      </section>
      <section>
        <h3>Try a plan</h3>
        <div className="sim-act">
          {plans.map(([p, label]) => (
            <button type="button" key={p} className={`btn sm ${b.plan === p && b.forced ? 'primary' : 'soft'}`} onClick={() => onForce(id, p)}>
              {label}
            </button>
          ))}
          <button type="button" className="btn sm ghost" onClick={() => onForce(id, 'auto')} disabled={!b.forced}>
            Let the owner decide
          </button>
        </div>
        <p className="sim-note">A plan you set stays until you let the owner decide again. Run a week to see what it does.</p>
      </section>
      <section>
        <h3>Week by week</h3>
        {b.hist.length === 0 ? (
          <p className="sim-note">{b.plan === 'off' ? 'Not on neigh yet.' : 'Run a week.'}</p>
        ) : (
          <div className="biz-table-wrap">
            <table className="biz-table">
              <thead>
                <tr>
                  <th>Wk</th>
                  <th>Plan</th>
                  <th>Seen free</th>
                  <th>Seen paid</th>
                  <th>Visits</th>
                  <th>Paid</th>
                  <th>₹1 →</th>
                </tr>
              </thead>
              <tbody>
                {[...b.hist].reverse().map((h) => (
                  <tr key={h.week} title={h.note}>
                    <td>{h.week}</td>
                    <td>{PLAN_LABEL[h.plan]}</td>
                    <td>{num(h.freeViews)}</td>
                    <td>{num(h.paidViews)}</td>
                    <td>{h.visits.toFixed(1)}</td>
                    <td>{h.spend ? rupees(h.spend) : '—'}</td>
                    <td>{h.roi != null ? h.roi.toFixed(1) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {b.last?.note && <p className="sim-note">Last week it {b.last.note}.</p>}
      </section>
    </div>
  );
}

function SettingsPanel({ world, settings, onChange, onCategory, onArea, onReset, dirty, onRebuild }) {
  const cats = CATEGORIES.map((c) => categoryOf(c.key, settings));
  const cols = [
    ['per10k', 'Per 10k', 0.1],
    ['gst', 'GSTIN', 0.05],
    ['ticket', '₹ a visit', 10],
    ['margin', 'Keeps', 0.05],
    ['travel', 'km', 0.5],
    ['appeal', 'Appeal', 0.05],
    ['readiness', 'Ready', 0.05],
  ];
  return (
    <div className="sim-explain">
      {dirty && (
        <div className="biz-dirty">
          <span>Some changes take effect when the city is rebuilt.</span>
          <button type="button" className="btn primary sm" onClick={onRebuild}>
            Rebuild the city
          </button>
        </div>
      )}
      <section>
        <h3>Season and weather</h3>
        <div className="sim-act">
          <select className="biz-select" value={settings.season.month} onChange={(e) => onChange('season.month', Number(e.target.value))} aria-label="Starting month">
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                Start in {m}
                {CITIES[world.cityKey].seasons[i + 1] ? ` (${CITIES[world.cityKey].seasons[i + 1].label})` : ''}
              </option>
            ))}
          </select>
          <select className="biz-select" value={settings.season.weather} onChange={(e) => onChange('season.weather', e.target.value)} aria-label="Weather">
            {Object.entries(WEATHER).map(([k, w]) => (
              <option key={k} value={k}>
                {w.label}
              </option>
            ))}
          </select>
        </div>
        <label className="biz-check">
          <input type="checkbox" checked={settings.season.calendar} onChange={(e) => onChange('season.calendar', e.target.checked)} /> Months pass as weeks run (festivals and weather follow)
        </label>
        <label className="biz-check">
          <input type="checkbox" checked={settings.world.services} onChange={(e) => onChange('world.services', e.target.checked, true)} /> Include skilled services (plumbers, electricians), for later
        </label>
      </section>
      {fieldsFor(world.cityKey).map((g) => (
        <section key={g.group}>
          <h3>{g.group}</h3>
          {g.note && <p className="sim-note">{g.note}</p>}
          {g.items.map((f) => (
            <Dial key={f[0]} field={f} settings={settings} onChange={onChange} />
          ))}
        </section>
      ))}
      <section>
        <h3>Kinds of business</h3>
        <p className="sim-note">How many for every 10,000 residents, share with a GSTIN, a typical visit in rupees, the share the shop keeps, how far people travel for it, how well an offer from it lands, and how ready its owners are. Counts and readiness rebuild the city.</p>
        <div className="biz-table-wrap">
          <table className="biz-table biz-edit">
            <thead>
              <tr>
                <th>Kind</th>
                {cols.map(([k, label]) => (
                  <th key={k}>{label}</th>
                ))}
                <th>In</th>
              </tr>
            </thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.key} className={c.off || (c.later && !settings.world.services) ? 'off' : ''}>
                  <td>{labelOf(world.cityKey, c.key)}</td>
                  {cols.map(([k, , step]) => (
                    <td key={k}>
                      <input type="number" step={step} min="0" value={c[k]} onChange={(e) => onCategory(c.key, k, Number(e.target.value))} aria-label={`${c.label}: ${k}`} />
                    </td>
                  ))}
                  <td>
                    <input type="checkbox" checked={!c.off} onChange={(e) => onCategory(c.key, 'off', !e.target.checked)} aria-label={`Include ${c.label}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h3>Kinds of area</h3>
        <p className="sim-note">Residents (thousands), spend compared with the city’s usual, and how app-ready the area is. All rebuild the city.</p>
        <div className="biz-table-wrap">
          <table className="biz-table biz-edit">
            <thead>
              <tr>
                <th>Area</th>
                <th>Residents (k)</th>
                <th>Spend ×</th>
                <th>App-ready ×</th>
                <th>Here</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(AREA_TYPES).map((type) => {
                const a = areaOf(type, settings);
                return (
                  <tr key={type}>
                    <td>{a.label}</td>
                    {[
                      ['residents', 5],
                      ['spend', 0.05],
                      ['digital', 0.05],
                    ].map(([k, step]) => (
                      <td key={k}>
                        <input type="number" step={step} min="0" value={a[k]} onChange={(e) => onArea(type, k, Number(e.target.value))} aria-label={`${a.label}: ${k}`} />
                      </td>
                    ))}
                    <td>{world.places.filter((p) => p.type === type).length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <button type="button" className="btn soft sm" onClick={onReset}>
        Put everything back to the defaults
      </button>
    </div>
  );
}

// ── The page ──────────────────────────────────────────────────────────

const REBUILD_CATEGORY = new Set(['per10k', 'gst', 'readiness', 'off']);

export default function BizSim({ modeSwitch }) {
  const [cityKey, setCityKey] = useState(() => (CITIES[load(CITY_KEY, 'ahmedabad')] ? load(CITY_KEY, 'ahmedabad') : 'ahmedabad'));
  const [settings, setSettings] = useState(() => merge(DEFAULTS, load(SETTINGS_KEY, {})));
  const [world, setWorld] = useState(() => buildWorld(cityKey, merge(DEFAULTS, load(SETTINGS_KEY, {}))));
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState('overview');
  const [place, setPlace] = useState(null);
  const [bizId, setBizId] = useState(null);
  const [filterCat, setFilterCat] = useState('');
  const [play, setPlay] = useState(false);
  const [dirty, setDirty] = useState(false);
  const ref = useRef({});
  ref.current = { world, settings };

  useEffect(() => save(SETTINGS_KEY, settings), [settings]);
  useEffect(() => save(CITY_KEY, cityKey), [cityKey]);

  const rebuild = (key = cityKey, s = settings) => {
    setPlay(false);
    setWorld(buildWorld(key, s));
    setPlace(null);
    setBizId(null);
    setDirty(false);
    setVersion((v) => v + 1);
  };
  const run = (weeks) => {
    const { world: w, settings: s } = ref.current;
    for (let i = 0; i < weeks; i++) runWeek(w, s);
    setVersion((v) => v + 1);
  };
  useEffect(() => {
    if (!play) return;
    const t = setInterval(() => run(1), 650);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);

  const change = (path, value, needsRebuild) => {
    const next = setPath(settings, path, value);
    setSettings(next);
    if (needsRebuild) setDirty(true);
    else if (path.startsWith('radii.')) {
      measure(world, next);
      setVersion((v) => v + 1);
    }
  };
  const changeCategory = (key, field, value) => {
    setSettings((s) => setPath(s, `categories.${key}.${field}`, value));
    if (REBUILD_CATEGORY.has(field)) setDirty(true);
  };
  const changeArea = (type, field, value) => {
    setSettings((s) => setPath(s, `areas.${type}.${field}`, value));
    setDirty(true);
  };
  const reset = () => {
    setSettings(DEFAULTS);
    rebuild(cityKey, DEFAULTS);
  };
  const pickCity = (key) => {
    setCityKey(key);
    setFilterCat('');
    rebuild(key);
  };
  const pickBiz = (id) => {
    setBizId(id);
    setTab('business');
  };
  const pickPlace = (idx) => {
    setPlace(idx);
    setTab('area');
  };
  const force = (id, plan) => {
    forcePlan(world, settings, id, plan);
    setVersion((v) => v + 1);
  };

  const cond = conditions(world, settings);
  const counts = useMemo(() => tally(world).counts, [world, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = filterCat ? world.biz.filter((b) => b.cat === filterCat).length : world.biz.length;
  const drawnEvery = Math.max(1, Math.ceil(shown / 20000));

  return (
    <div className="sim biz">
      <header className="sim-top">
        <span className="wordmark">neigh</span>
        <span className="sim-title">simulator</span>
        {modeSwitch}
        <Segmented className="biz-city" value={cityKey} onChange={pickCity} items={CITY_KEYS.map((k) => ({ value: k, label: CITIES[k].name }))} />
        <span className="sim-clock">
          Week {world.week} · {monthName(cond.month)}
          {cond.season ? ` · ${cond.season.label}` : ''}
        </span>
        <span className="biz-runs">
          <button type="button" className="btn soft sm" onClick={() => run(1)}>
            +1 week
          </button>
          <button type="button" className="btn soft sm" onClick={() => run(4)}>
            +1 month
          </button>
          <button type="button" className="btn soft sm" onClick={() => run(26)}>
            +6 months
          </button>
          <button type="button" className={`btn sm ${play ? 'soft' : 'primary'}`} onClick={() => setPlay(!play)}>
            {play ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => rebuild()}>
            Start over
          </button>
        </span>
      </header>

      <div className="sim-body biz-body">
        <div className="sim-map-wrap">
          <BizMap world={world} version={version} radii={settings.radii} selectedPlace={place} selectedBiz={bizId} filterCat={filterCat} onPickPlace={pickPlace} onPickBiz={pickBiz} />
          <div className="sim-tools">
            <select className="biz-select" value={filterCat} onChange={(e) => setFilterCat(e.target.value)} aria-label="Show one kind of business">
              <option value="">Every kind of business</option>
              {activeCategories(settings).map((c) => (
                <option key={c.key} value={c.key}>
                  {labelOf(cityKey, c.key)}
                </option>
              ))}
            </select>
            <p>
              {num(shown)} businesses{drawnEvery > 1 ? `, one dot for every ${drawnEvery}` : ''}. Click a dot for that business, or a name for its neighbourhood.
            </p>
          </div>
          <div className="sim-legend">
            <span className="sim-key">
              {Object.entries(PLAN_LABEL).map(([k, label]) => (
                <span key={k}>
                  <i className="d" style={{ background: PLAN_COLOR[k] }} /> {label} {num(counts[k])}
                </span>
              ))}
            </span>
          </div>
        </div>

        <aside className="sim-panel">
          <Tabs
            items={[
              { value: 'overview', label: 'Overview' },
              { value: 'area', label: 'Area' },
              { value: 'business', label: 'A business' },
              { value: 'settings', label: 'Settings' },
            ]}
            value={tab}
            onChange={setTab}
            className="sim-tabs"
          />
          <div className="sim-panel-body">
            {tab === 'overview' && <Overview world={world} settings={settings} onPickBiz={pickBiz} onPickPlace={pickPlace} />}
            {tab === 'area' && <AreaPanel world={world} place={place} onPickBiz={pickBiz} onPickPlace={pickPlace} />}
            {tab === 'business' && <BusinessPanel world={world} settings={settings} id={bizId} onForce={force} />}
            {tab === 'settings' && (
              <SettingsPanel world={world} settings={settings} onChange={change} onCategory={changeCategory} onArea={changeArea} onReset={reset} dirty={dirty} onRebuild={() => rebuild()} />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
