// The simulator's side panels: what just happened and why, what the person
// sees, acting on a neigh, the rule dials, and the city's controls.
import { useEffect, useState } from 'react';
import { Icon } from '../components/icons.jsx';
import { Segmented } from '../components/ui.jsx';
import { clockTime, kmLabel } from './api.js';

const STATE_ICON = { ok: 'check', no: 'close', wait: 'clock', info: 'chevronRight' };

export function Steps({ steps }) {
  if (!steps?.length) return null;
  return (
    <ol className="sim-steps">
      {steps.map((s, i) => (
        <li key={i} className={`${s.state}${s.gap ? ' gap' : ''}`}>
          <span className="sim-step-mark">
            <Icon name={STATE_ICON[s.state] || 'chevronRight'} size={13} strokeWidth={2.6} />
          </span>
          <div>
            <strong>{s.title}</strong>
            <p>{s.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Stepper({ value, onChange, min = 0, max = 50 }) {
  return (
    <span className="sim-stepper">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Fewer">
        <Icon name="minus" size={14} />
      </button>
      <b>{value}</b>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="More">
        <Icon name="plus" size={14} />
      </button>
    </span>
  );
}

const zoneLine = (v) => {
  const p = v.presence;
  if (v.model === 'old') return `Feed starts from home, ${v.person.home.place}`;
  if (p.kind === 'visiting') return `Visiting ${p.place}${p.since ? `, since ${clockTime(p.since)}` : ''}`;
  if (p.kind === 'work') return `At their work or study place, ${p.place}`;
  if (p.kind === 'away') return 'Outside the city';
  return `At home in ${v.person.home.place}`;
};

// What just happened, step by step, and what the person sees as a result.
export function Explain({ explain, view, diff, legs, onPickNeigh, neighId }) {
  if (!view) return <p className="sim-empty">Pick a person on the map to begin.</p>;
  const total = view.rings.reduce((a, r) => a + r.count, 0) || 1;
  return (
    <div className="sim-explain">
      {explain ? (
        <section>
          <h3>
            What just happened <span>{explain.title}</span>
          </h3>
          {explain.error && <p className="sim-refused">Refused: {explain.error}</p>}
          <Steps steps={explain.steps} />
          {legs?.length > 0 && (
            <table className="sim-legs">
              <tbody>
                {legs.map((l, i) => (
                  <tr key={i} className={l.switched ? 'switched' : ''}>
                    <td>{l.time}</td>
                    <td>{l.label}</td>
                    <td>
                      {l.kind === 'visiting' ? `visiting ${l.place}` : l.kind === 'away' ? 'outside the city' : l.kind === 'work' ? `at work, ${l.place}` : 'home'}
                    </td>
                    <td className={l.state}>{l.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : (
        <section>
          <h3>How to use this</h3>
          <p className="sim-hint">
            Drag the person (the round marker with their initials) to another part of the city and let go. The steps the app takes will appear here, the circles on the map
            will follow, and the phone on the right will show their feed change. Click any dot to pick someone else.
          </p>
        </section>
      )}

      <section>
        <h3>What {view.person.name.split(' ')[0]} sees now</h3>
        <div className={`sim-zone k-${view.model === 'old' ? 'home' : view.presence.kind}`}>
          <strong>{zoneLine(view)}</strong>
          <span>
            Feed centred on {view.center.name}
            {view.center.kind === 'visiting' ? ', where they are' : view.center.kind === 'work' ? ', their work place' : ', their home'}
          </span>
        </div>
        {view.notes.map((n) => (
          <p key={n} className="sim-note">
            {n}
          </p>
        ))}
        <div className="sim-rings">
          {view.rings.map((r, i) => (
            <div key={r.km} className="sim-ring-row">
              <span>{i === 0 ? `Within ${r.km} km` : i === view.rings.length - 1 ? 'Rest of the city' : `Out to ${r.km} km`}</span>
              <span className="sim-ring-bar">
                <i style={{ width: `${Math.max(2, (r.count / total) * 100)}%` }} className={i === 0 ? 'first' : ''} />
              </span>
              <b>{r.count}</b>
            </div>
          ))}
        </div>
        {diff && (diff.entered.length > 0 || diff.left.length > 0) && (
          <p className="sim-diff">
            In their first ring: <b className="in">{diff.entered.length} new</b>, <b className="out">{diff.left.length} gone</b>, {diff.same} the same as before.
          </p>
        )}
        <h4>Can post from</h4>
        <div className="sim-posting">
          {view.posting.map((o) => (
            <span key={o.from} className={o.ok ? 'ok' : 'no'} title={o.why || ''}>
              <Icon name={o.ok ? 'check' : 'close'} size={12} strokeWidth={2.8} />
              {o.from === 'anywhere' ? o.place : `${o.from === 'here' ? 'here' : o.from}: ${o.place}`}
            </span>
          ))}
        </div>
        {view.posting.filter((o) => !o.ok).map((o) => (
          <p key={o.from} className="sim-note">
            {o.why}
          </p>
        ))}

        <h4>
          First in their feed <span>{view.rings[0].count}</span>
        </h4>
        <div className="sim-feed">
          {view.rings[0].posts.slice(0, 40).map((p) => {
            const isNew = diff?.entered.includes(p.id);
            return (
              <button type="button" key={p.id} className={`${p.id === neighId ? 'on' : ''}${isNew ? ' fresh' : ''}`} onClick={() => onPickNeigh(p.id)}>
                <span className={`sim-why ${p.via || 'origin'}`}>{p.why}</span>
                <span className="sim-feed-text">{p.text}</span>
                <span className="sim-feed-meta">
                  {p.author}
                  {p.visiting_from ? ` · visiting from ${p.visiting_from}` : ''}
                </span>
              </button>
            );
          })}
          {view.rings[0].count === 0 && <p className="sim-note">Nothing within {view.rings[0].km} km. The feed widens to the next ring.</p>}
        </div>
      </section>
    </div>
  );
}

// One neigh: where it stands in each neighbourhood, and the things a crowd
// can do to it.
export function NeighPanel({ neigh, view, places, reasons, model, act, nearby, onPickNeigh, onClose }) {
  const [place, setPlace] = useState(view?.person.home.place_id || places[0]?.id);
  const [k, setK] = useState(2);
  const [reportK, setReportK] = useState(3);
  const [reason, setReason] = useState('spam');
  const [hide, setHide] = useState(3);
  useEffect(() => {
    if (view) setPlace(view.person.home.place_id);
  }, [view?.person.id, view?.person.home.place_id]);

  if (!neigh) {
    return (
      <div className="sim-explain">
        <section>
          <h3>Pick a neigh</h3>
          <p className="sim-hint">Click a dark dot on the map, or one from this list, to see where it stands and have people pass it on, flag it or report it.</p>
          <div className="sim-feed">
            {nearby.slice(0, 60).map((n) => (
              <button type="button" key={n.id} onClick={() => onPickNeigh(n.id)}>
                <span className={`sim-why ${n.reached ? 'arrival' : 'origin'}`}>
                  {n.place} · {kmLabel(n.d)} away{n.passes ? ` · ${n.passes} passes` : ''}
                  {n.reached ? ` · arrived in ${n.reached}` : ''}
                  {n.hidden ? ' · hidden' : ''}
                </span>
                <span className="sim-feed-text">{n.text}</span>
                <span className="sim-feed-meta">{n.author}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const p = neigh.post;
  const placeName = places.find((x) => x.id === place)?.name;
  const c = neigh.report.case;
  const me = view?.person;
  return (
    <div className="sim-explain">
      <section>
        <h3>
          The neigh
          <button type="button" className="sim-link" onClick={onClose}>
            Pick another
          </button>
        </h3>
        <div className={`sim-neigh${p.hidden ? ' hidden' : ''}`}>
          <p>{p.text}</p>
          <span>
            {p.author} · posted in {neigh.origin.place} · {clockTime(p.created_at)}
            {p.visiting_from ? ` · visiting from ${p.visiting_from}` : ''}
          </span>
          {p.hidden && <b>Hidden from feeds</b>}
          {neigh.town && <b className="town">Talk of the town</b>}
        </div>
      </section>

      <section>
        <h3>Where it stands</h3>
        {neigh.places.length === 0 && <p className="sim-note">Nobody outside {neigh.origin.place} has passed it on yet. It shows only to people near where it was posted.</p>}
        <div className="sim-standing">
          {neigh.places.map((s) => (
            <div key={s.place_id} className={s.arrived ? 'arrived' : ''}>
              <span>{s.place}</span>
              <span className="sim-ring-bar">
                <i style={{ width: `${Math.min(100, Math.max(0, (s.score / s.needed) * 100))}%` }} className={s.arrived ? 'ok' : 'first'} />
              </span>
              <b>
                {s.arrived ? 'arrived' : `${s.score} of ${s.needed}`}
                {s.flags ? ` · ${s.flags} flags` : ''}
              </b>
            </div>
          ))}
        </div>
        {model === 'new' && <p className="sim-note">A neighbourhood needs half the square root of its residents, between the fewest and the most set in Rules.</p>}
      </section>

      <section>
        <h3>Pass it on</h3>
        <div className="sim-act">
          <Stepper value={k} onChange={setK} min={1} max={30} />
          <span>residents of</span>
          <select value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Neighbourhood">
            {places.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.residents}, needs {x.needed})
              </option>
            ))}
          </select>
          <button type="button" className="btn primary sm" onClick={() => act('pass', { post_id: p.id, place_id: place, k }, `${k} in ${placeName} pass it on`)}>
            Pass on
          </button>
        </div>
        {me && (
          <div className="sim-act">
            <button type="button" className="btn soft sm" onClick={() => act('pass', { post_id: p.id, user_id: me.id }, `${me.name.split(' ')[0]} passes it on`)}>
              {me.name.split(' ')[0]} passes it on
            </button>
            {model === 'new' && (
              <button type="button" className="btn soft sm" onClick={() => act('flag', { post_id: p.id, place_id: place, k }, `${k} in ${placeName} say not for here`)}>
                {k} say “not for {placeName}”
              </button>
            )}
          </div>
        )}
      </section>

      <section>
        <h3>Report it</h3>
        <div className="sim-act">
          <Stepper value={reportK} onChange={setReportK} min={1} max={10} />
          <span>locals report it as</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
            {Object.entries(reasons).map(([id, label]) => (
              <option key={id} value={id}>
                {label.toLowerCase()}
              </option>
            ))}
          </select>
          <button type="button" className="btn primary sm" onClick={() => act('report', { post_id: p.id, k: reportK, reason }, `${reportK} locals report it`)}>
            Report
          </button>
        </div>
        <p className="sim-note">
          {neigh.report.reports} of {neigh.report.needed} reports so far.
        </p>
        {c && (
          <div className="sim-case">
            <strong>
              {c.kind === 'admin' ? 'With an admin' : 'Jury'} · {c.status === 'open' ? 'deciding' : c.status}
            </strong>
            {c.jurors.length > 0 && (
              <div className="sim-jurors">
                {c.jurors.map((j) => (
                  <span key={j.user_id} className={j.vote || ''}>
                    {j.name.split(' ')[0]}
                    <small>{j.vote ? j.vote : 'waiting'}</small>
                  </span>
                ))}
              </div>
            )}
            {c.status === 'open' && c.kind === 'jury' && (
              <div className="sim-act">
                <Stepper value={Math.min(hide, c.jurors.length)} onChange={setHide} min={0} max={c.jurors.length} />
                <span>vote to hide, the rest to keep</span>
                <button type="button" className="btn primary sm" onClick={() => act('jury', { post_id: p.id, hide }, 'The jury votes')}>
                  Vote
                </button>
              </div>
            )}
            {c.status === 'open' && c.kind === 'admin' && (
              <div className="sim-act">
                <button type="button" className="btn soft sm" onClick={() => act('jury', { post_id: p.id, admin: true, action: 'keep' }, 'An admin keeps it')}>
                  Admin keeps it
                </button>
                <button type="button" className="btn primary sm" onClick={() => act('jury', { post_id: p.id, admin: true, action: 'hide' }, 'An admin hides it')}>
                  Admin hides it
                </button>
                <button type="button" className="btn ghost sm danger" onClick={() => act('jury', { post_id: p.id, admin: true, action: 'suspend' }, 'An admin suspends the author')}>
                  Suspend the author
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// The numbers behind the rules. Each change takes effect at once, in the
// simulator and in the app beside it.
// The feed's rings, typed in as five distances.
function RingsEditor({ rings, onChange }) {
  const [draft, setDraft] = useState(rings.map(String));
  useEffect(() => setDraft(rings.map(String)), [rings]);
  const values = draft.map(Number);
  const ok = values.every((v, i) => Number.isFinite(v) && v > 0 && v <= 60 && (i === 0 || v > values[i - 1]));
  const changed = values.some((v, i) => v !== rings[i]);
  return (
    <section>
      <h3>Feed rings</h3>
      <p className="sim-hint">The feed starts in the first ring and widens through the others as people scroll. The first is the neighbourhood; the last is the whole city.</p>
      <div className="sim-act">
        {draft.map((v, i) => (
          <input
            key={i}
            className="sim-num sm"
            type="number"
            step="0.1"
            min="0.1"
            max="60"
            value={v}
            onChange={(e) => setDraft((d) => d.map((x, j) => (j === i ? e.target.value : x)))}
            aria-label={`Ring ${i + 1} in km`}
          />
        ))}
        <span>km</span>
      </div>
      <div className="sim-act">
        <button type="button" className="btn primary sm" disabled={!ok || !changed} onClick={() => onChange({ rings: values })}>
          Use these rings
        </button>
        {!ok && <span className="sim-note">Each ring must be bigger than the one before, up to 60 km.</span>}
      </div>
    </section>
  );
}

export function RulesPanel({ rules, dials, onChange, onReset }) {
  const [draft, setDraft] = useState(rules);
  useEffect(() => setDraft(rules), [rules]);
  const groups = [...new Set(dials.map((d) => d.group))];
  return (
    <div className="sim-explain">
      <section>
        <h3>Which rules</h3>
        <Segmented
          value={rules.model}
          onChange={(model) => onChange({ model })}
          items={[
            { value: 'old', label: 'Today’s rules' },
            { value: 'new', label: 'New rules' },
          ]}
        />
        <p className="sim-hint">
          {rules.model === 'new'
            ? 'The feed follows where people are; a neigh arrives in a neighbourhood when enough residents pass it on; posting is from your own places or where you are.'
            : 'The feed always starts from home; one pass carries a neigh straight to the passer’s neighbourhood; anyone can post anywhere in the city.'}
        </p>
      </section>
      {rules.rings && <RingsEditor rings={rules.rings} onChange={onChange} />}
      {groups.map((g) => (
        <section key={g}>
          <h3>{g}</h3>
          {dials
            .filter((d) => d.group === g)
            .map((d) => (
              <label key={d.key} className="sim-dial">
                <span>
                  {d.label}
                  <b>
                    {draft[d.key]}
                    {d.unit ? ` ${d.unit}` : ''}
                  </b>
                </span>
                <input
                  type="range"
                  min={d.min}
                  max={d.max}
                  step={d.step}
                  value={draft[d.key]}
                  onChange={(e) => setDraft((r) => ({ ...r, [d.key]: Number(e.target.value) }))}
                  onPointerUp={(e) => onChange({ [d.key]: Number(e.target.value) })}
                  onKeyUp={(e) => onChange({ [d.key]: Number(e.target.value) })}
                />
                <small>
                  {d.help}
                  {draft[d.key] !== d.def ? ` Default: ${d.def}${d.unit ? ` ${d.unit}` : ''}.` : ''}
                </small>
              </label>
            ))}
        </section>
      ))}
      <button type="button" className="btn soft sm" onClick={onReset}>
        Put every dial back to its default
      </button>
    </div>
  );
}

// The crowd, the clock and letting the city run by itself.
export function CityPanel({ config, counts, onCrowd, onClock, play, setPlay, pace, setPace, activity, setActivity, log, travelling, onPickPerson, onPickNeigh, busy }) {
  const [n, setN] = useState(config.crowd || 1000);
  const [per, setPer] = useState(40);
  return (
    <div className="sim-explain">
      <section>
        <h3>The crowd</h3>
        <div className="sim-act">
          <input className="sim-num" type="number" min="0" max="5000" step="100" value={n} onChange={(e) => setN(Number(e.target.value))} aria-label="How many people" />
          <span>people, with</span>
          <input className="sim-num sm" type="number" min="0" max="300" step="10" value={per} onChange={(e) => setPer(Number(e.target.value))} aria-label="Neighs per hundred people" />
          <span>neighs per 100</span>
        </div>
        <div className="sim-act">
          <button type="button" className="btn primary sm" onClick={() => onCrowd(n, per)} disabled={busy}>
            {config.crowd ? 'Rebuild the crowd' : 'Build the crowd'}
          </button>
          {config.crowd > 0 && (
            <button type="button" className="btn ghost sm" onClick={() => onCrowd(0, 0)} disabled={busy}>
              Remove them
            </button>
          )}
        </div>
        <p className="sim-note">
          {config.crowd} simulated people and the {config.sample} sample neighbours, spread over {config.places.length} neighbourhoods, denser in the middle of the city. About one in three
          also has a work or study place; about one in eight is a newcomer.
        </p>
        <div className="sim-counts">
          <span className="home">{counts[0]} home</span>
          <span className="work">{counts[1]} at work</span>
          <span className="visiting">{counts[2]} visiting</span>
          <span className="away">{counts[3]} away</span>
        </div>
      </section>

      <section>
        <h3>The clock</h3>
        <p className="sim-clock-big">{config.clock.label}</p>
        <div className="sim-act">
          {[
            [3, '+3 min'],
            [60, '+1 hour'],
            [1440, '+1 day'],
            [10080, '+1 week'],
            [87840, '+61 days'],
          ].map(([m, label]) => (
            <button type="button" key={m} className="btn soft sm" onClick={() => onClock({ advance_min: m })}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="sim-link" onClick={() => onClock({ reset: true })}>
          Back to the real time{config.clock.offset_min ? ` (${Math.round(config.clock.offset_min / 60)} h ahead now)` : ''}
        </button>
        <p className="sim-note">Waits in the rules (two minutes in a new area, 48 hours of passes, 60 days between moves) run on this clock, so you can skip ahead to test them.</p>
      </section>

      <section>
        <h3>Let the city run</h3>
        <div className="sim-act">
          <button type="button" className={`btn sm ${play ? 'soft' : 'primary'}`} onClick={() => setPlay(!play)}>
            <Icon name={play ? 'close' : 'arrowRight'} size={15} /> {play ? 'Pause' : 'Play'}
          </button>
          <span>each second is</span>
          <select value={pace} onChange={(e) => setPace(Number(e.target.value))} aria-label="Minutes per second">
            <option value={3}>3 min</option>
            <option value={10}>10 min</option>
            <option value={30}>30 min</option>
          </select>
        </div>
        <label className="sim-dial">
          <span>
            How busy <b>{Math.round(activity * 100)}%</b>
          </span>
          <input type="range" min="0" max="1" step="0.05" value={activity} onChange={(e) => setActivity(Number(e.target.value))} />
          <small>People set off for work or another neighbourhood and come back, post, and pass on what they find interesting. {travelling} on the move right now.</small>
        </label>
        <div className="sim-log">
          {log.length === 0 && <p className="sim-note">Press Play. What happens shows here.</p>}
          {log.map((e, i) => (
            <button type="button" key={i} onClick={() => (e.post_id ? onPickNeigh(e.post_id) : e.user_id ? onPickPerson(e.user_id) : null)}>
              <Icon name={e.icon} size={14} />
              <span>{e.text}</span>
              <small>{e.time}</small>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
