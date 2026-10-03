import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/icons.jsx';
import { Segmented, Spinner, Tabs } from '../components/ui.jsx';
import { clockTime, initials, sim } from './api.js';
import SimMap from './SimMap.jsx';
import { CityPanel, Explain, NeighPanel, RulesPanel, Steps } from './panels.jsx';

function useWide(query) {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const change = () => setOn(mq.matches);
    mq.addEventListener('change', change);
    return () => mq.removeEventListener('change', change);
  }, [query]);
  return on;
}

const first = (name) => name.split(' ')[0];

export default function Sim({ modeSwitch }) {
  const [config, setConfig] = useState(null);
  const [fatal, setFatal] = useState(null);
  const people = useRef([]);
  const [peopleVersion, setPeopleVersion] = useState(0);
  const [view, setView] = useState(null);
  const [token, setToken] = useState(null);
  const [explain, setExplain] = useState(null);
  const [legs, setLegs] = useState(null);
  const [diff, setDiff] = useState(null);
  const lastFirst = useRef(null);
  const [other, setOther] = useState(null);
  const [neigh, setNeigh] = useState(null);
  const [nearby, setNearby] = useState([]);
  const [tab, setTab] = useState('explain');
  const [mode, setMode] = useState('drag');
  const [speed, setSpeed] = useState(22);
  const [layers, setLayers] = useState({ places: true, people: true, neighs: true });
  const [trip, setTrip] = useState(null);
  const [play, setPlay] = useState(false);
  const [pace, setPace] = useState(3);
  const [activity, setActivity] = useState(0.5);
  const [log, setLog] = useState([]);
  const [travelling, setTravelling] = useState(0);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(null);
  const phone = useRef(null);
  const wide = useWide('(min-width: 1240px)');
  const meId = view?.person.id;
  const state = useRef({});
  state.current = { meId, otherId: other?.person.id, neighId: neigh?.post.id, pace, activity };

  // The app in the phone reloads itself when told something changed.
  const syncPhone = useCallback(() => {
    phone.current?.contentWindow?.postMessage({ type: 'neigh:sync' }, window.location.origin);
  }, []);

  const putRows = useCallback((rows) => {
    if (!rows?.length) return;
    const byId = new Map(rows.map((r) => [r[0], r]));
    people.current = people.current.map((r) => byId.get(r[0]) || r);
    setPeopleVersion((v) => v + 1);
  }, []);

  // Take in a fresh view of the person, and work out what changed in the
  // first ring of their feed since the last one.
  const takeView = useCallback((v, fresh = false) => {
    const ids = v.rings[0].posts.map((p) => p.id);
    const last = lastFirst.current;
    let changed = true;
    if (!fresh && last?.id === v.person.id) {
      const before = new Set(last.ids);
      const now = new Set(ids);
      const entered = ids.filter((i) => !before.has(i));
      const left = last.ids.filter((i) => !now.has(i));
      setDiff({ entered, left, same: ids.length - entered.length });
      changed = entered.length > 0 || left.length > 0 || last.kind !== v.presence.kind || last.center !== v.center.name;
    } else setDiff(null);
    lastFirst.current = { id: v.person.id, ids, kind: v.presence.kind, center: v.center.name };
    setView(v);
    setConfig((c) => c && { ...c, clock: v.clock });
    return changed;
  }, []);

  const loadNearby = useCallback(async (v) => {
    try {
      setNearby(await sim(`/neighs?lat=${v.center.lat}&lng=${v.center.lng}&km=4`));
    } catch {}
  }, []);

  const loadPeople = useCallback(async () => {
    const d = await sim('/people');
    people.current = d.people;
    setPeopleVersion((v) => v + 1);
    return d.people;
  }, []);

  const selectMe = useCallback(
    async (id) => {
      const [v, t] = await Promise.all([sim(`/view?user_id=${id}`), sim(`/token/${id}`)]);
      setToken(t.token);
      takeView(v, true);
      setExplain(null);
      setLegs(null);
      setOther((o) => (o?.person.id === id ? null : o));
      setFocus({ lat: v.center.lat, lng: v.center.lng, zoom: 13, key: Date.now() });
      loadNearby(v);
    },
    [takeView, loadNearby]
  );

  // Start: the rules, everyone, and the first person (the sample neighbour
  // the demo login uses, if there is one).
  useEffect(() => {
    (async () => {
      try {
        const c = await sim('/config');
        setConfig(c);
        const rows = await loadPeople();
        const start = rows.find((r) => r[0] === 2) || rows.find((r) => !r[5]) || rows[0];
        if (start) await selectMe(start[0]);
      } catch (err) {
        setFatal(err.message);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshMine = useCallback(async () => {
    const id = state.current.meId;
    if (!id) return false;
    return takeView(await sim(`/view?user_id=${id}`));
  }, [takeView]);

  const refreshNeigh = useCallback(async () => {
    const { neighId, meId: id } = state.current;
    if (!neighId) return;
    try {
      setNeigh(await sim(`/post/${neighId}?user_id=${id}`));
    } catch {
      setNeigh(null);
    }
  }, []);

  // Run one action: show what it did, or why it failed.
  const run = async (title, fn) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setExplain({ title, steps: [], error: err.message });
    } finally {
      setBusy(false);
    }
  };

  const dropMe = (ll) =>
    run('', async () => {
      const out = await sim('/reading', { method: 'POST', body: { user_id: meId, lat: ll.lat, lng: ll.lng, settle: true } });
      setExplain({ title: `${first(view.person.name)} is moved`, steps: out.steps });
      setLegs(null);
      takeView(out.view);
      putRows([out.row]);
      syncPhone();
      loadNearby(out.view);
      setTab((t) => (t === 'neigh' && state.current.neighId ? t : 'explain'));
    });

  const dropOther = (ll) =>
    run('', async () => {
      const id = other.person.id;
      const out = await sim('/reading', { method: 'POST', body: { user_id: id, lat: ll.lat, lng: ll.lng, settle: true } });
      setExplain({ title: `${first(other.person.name)} is moved`, steps: out.steps });
      setLegs(null);
      setOther(out.view);
      putRows([out.row]);
      setTab('explain');
    });

  const tripMe = (ll) =>
    run('', async () => {
      const out = await sim('/travel', { method: 'POST', body: { user_id: meId, lat: ll.lat, lng: ll.lng, speed_kmh: speed } });
      const name = first(view.person.name);
      setTrip({
        legs: out.legs,
        done: () => {
          setTrip(null);
          setExplain({ title: `${name} travels`, steps: out.steps });
          setLegs(out.legs);
          takeView(out.view);
          putRows([out.row]);
          syncPhone();
          loadNearby(out.view);
          setTab('explain');
        },
      });
    });

  const pickPerson = (id) =>
    run('', async () => {
      if (id === meId) return;
      const v = await sim(`/view?user_id=${id}`);
      setOther(v);
    });

  const pickNeigh = (id) =>
    run('', async () => {
      const n = await sim(`/post/${id}?user_id=${meId}`);
      setNeigh(n);
      setTab('neigh');
      setFocus({ lat: n.post.lat, lng: n.post.lng, zoom: 13, key: Date.now() });
    });

  // Anything done to a neigh or by the person: pass, flag, report, jury,
  // post, move home, set a work place.
  const act = (kind, body, title) =>
    run(title, async () => {
      const out = await sim(`/${kind}`, { method: 'POST', body });
      setExplain({ title, steps: out.steps || [], error: out.ok === false ? out.error : null });
      setLegs(null);
      if (out.post) setNeigh(out.post);
      if (out.places) setConfig((c) => ({ ...c, places: out.places }));
      if (out.row) putRows([out.row]);
      if (out.view && out.view.person.id === meId) takeView(out.view);
      else await refreshMine();
      if (!out.post) await refreshNeigh();
      if (kind === 'post' && out.view) loadNearby(out.view);
      syncPhone();
    });

  const changeRules = (patch) =>
    run('The rules changed', async () => {
      const out = await sim('/rules', { method: 'POST', body: { patch } });
      setConfig((c) => ({ ...c, rules: out.rules, places: out.places, rings: out.rules.rings }));
      const what = patch.model
        ? out.rules.model === 'new'
          ? 'Switched to the new rules: the feed follows where people are, and a neigh needs enough residents to pass it on before it arrives.'
          : 'Switched to today’s rules: the feed always starts from home, and one pass carries a neigh to the passer’s neighbourhood.'
        : patch.rings
          ? `The feed now widens through ${out.rules.rings.join(', ')} km. Everyone's feed was reloaded.`
          : 'Arrivals were worked out again with the new number, and the feed was reloaded.';
      setExplain({ title: 'The rules changed', steps: [{ state: 'info', title: patch.model ? 'A different set of rules' : 'A dial moved', text: what }] });
      setLegs(null);
      await refreshMine();
      await refreshNeigh();
      await loadPeople();
      syncPhone();
    });

  const resetRules = () =>
    run('The rules changed', async () => {
      const out = await sim('/rules', { method: 'POST', body: { reset: true } });
      setConfig((c) => ({ ...c, rules: out.rules, places: out.places, rings: out.rules.rings }));
      await refreshMine();
      await refreshNeigh();
      syncPhone();
    });

  const changeClock = (body) =>
    run('The clock moved', async () => {
      const out = await sim('/clock', { method: 'POST', body });
      setConfig((c) => ({ ...c, clock: out.clock }));
      setExplain({
        title: 'The clock moved',
        steps: [
          body.reset
            ? { state: 'info', title: 'Back to the real time', text: 'Everyone is sent home, and anything that happened in the simulated future is removed.' }
            : { state: 'info', title: `It is now ${out.clock.label}`, text: 'Location readings age, passes fall out of their window, and waiting periods run down.' },
        ],
      });
      setLegs(null);
      await loadPeople();
      await refreshMine();
      await refreshNeigh();
      syncPhone();
    });

  const buildCrowd = (n, per) =>
    run('The crowd', async () => {
      setPlay(false);
      await sim('/crowd', { method: 'POST', body: { n, neighs_per_100: per } });
      const c = await sim('/config');
      setConfig(c);
      setOther(null);
      setNeigh(null);
      setLog([]);
      const rows = await loadPeople();
      const keep = rows.find((r) => r[0] === meId) || rows.find((r) => !r[5]) || rows[0];
      if (keep) await selectMe(keep[0]);
      syncPhone();
    });

  // Letting the city run: one tick a second.
  useEffect(() => {
    if (!play) return;
    let stopped = false;
    let running = false;
    const timer = setInterval(async () => {
      if (running || stopped) return;
      running = true;
      try {
        const s = state.current;
        const out = await sim('/tick', { method: 'POST', body: { minutes: s.pace, activity: s.activity, hold: [s.meId, s.otherId].filter(Boolean) } });
        if (stopped) return;
        putRows(out.rows);
        setTravelling(out.travelling);
        setConfig((c) => ({ ...c, clock: out.clock }));
        if (out.events.length) setLog((l) => [...out.events.map((e) => ({ ...e, time: clockTime(out.clock.now) })).reverse(), ...l].slice(0, 200));
        // The phone only reloads when the person's feed actually changed.
        if (await refreshMine()) syncPhone();
        if (out.events.some((e) => e.post_id === s.neighId)) refreshNeigh();
      } catch {
        setPlay(false);
      } finally {
        running = false;
      }
    }, 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [play, putRows, refreshMine, refreshNeigh, syncPhone]);

  // The same actions, from the browser console or a test script:
  //   __sim.move(23.03, 72.517)   __sim.trip(23.05, 72.55)   __sim.pick(id)
  useEffect(() => {
    // One object, refreshed each render, so a saved reference never goes stale.
    window.__sim = Object.assign(window.__sim || {}, {
      move: (lat, lng) => dropMe({ lat, lng }),
      moveOther: (lat, lng) => dropOther({ lat, lng }),
      trip: (lat, lng) => tripMe({ lat, lng }),
      pick: pickPerson,
      showAs: (id) => run('', () => selectMe(id)),
      neigh: pickNeigh,
      act,
      rules: changeRules,
      clock: changeClock,
    });
  });

  const meMap = useMemo(() => {
    if (!view) return null;
    const p = view.presence;
    const fresh = view.model === 'new';
    return {
      id: view.person.id,
      name: view.person.name,
      home: view.person.home,
      work: view.person.work,
      here: p.live && p.lat != null ? { lat: p.lat, lng: p.lng } : null,
      center: view.center,
      kind: fresh ? p.kind : 'home',
      zonePlaceId: fresh ? (p.kind === 'away' ? null : p.place_id) : view.person.home.place_id,
      candidatePlaceId: fresh ? p.candidate?.place_id : null,
    };
  }, [view]);

  const otherMap = useMemo(() => {
    if (!other) return null;
    const p = other.presence;
    const at = p.live && p.lat != null ? { lat: p.lat, lng: p.lng } : other.person.home;
    return { id: other.person.id, name: other.person.name, lat: at.lat, lng: at.lng, home: other.person.home, kind: p.kind };
  }, [other]);

  const counts = useMemo(() => {
    const c = [0, 0, 0, 0];
    for (const r of people.current) c[r[4]]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peopleVersion]);

  if (fatal) {
    return (
      <div className="sim sim-fatal">
        <h1>The simulator can’t start</h1>
        <p>{fatal}</p>
      </div>
    );
  }
  if (!config || !view) {
    return (
      <div className="sim sim-fatal">
        <Spinner />
      </div>
    );
  }

  const person = view.person;
  const here = view.presence;
  const at = here.live && here.lat != null ? { lat: here.lat, lng: here.lng } : person.home;
  const awayFromHome = here.live && here.kind !== 'home';
  const tabs = [
    { value: 'explain', label: 'What happened' },
    { value: 'neigh', label: 'A neigh' },
    { value: 'rules', label: 'Rules' },
    { value: 'city', label: 'City' },
    ...(wide ? [] : [{ value: 'app', label: 'The app' }]),
  ];

  // The real app, signed in as the selected person. Beside the panel on a
  // wide screen; a tab of the panel on a narrower one.
  const phoneEl = (
    <aside className={`sim-phone${wide ? '' : ` inpanel${tab === 'app' ? ' show' : ''}`}`}>
      <p className="sim-phone-cap">
        The app, as <strong>{person.name}</strong>
      </p>
      <div className="sim-phone-frame">{token && <iframe key={person.id} ref={phone} title="The app" src={`/?sim=${encodeURIComponent(token)}`} />}</div>
      <p className="sim-phone-note">This is the real app, on the same server. It reloads when something here changes what they see.</p>
    </aside>
  );

  return (
    <div className="sim">
      <header className="sim-top">
        <span className="wordmark">neigh</span>
        <span className="sim-title">simulator</span>
        {modeSwitch}
        <Segmented
          className="sim-model"
          value={config.rules.model}
          onChange={(model) => changeRules({ model })}
          items={[
            { value: 'old', label: 'Today’s rules' },
            { value: 'new', label: 'New rules' },
          ]}
        />
        <span className="sim-clock">
          <Icon name="clock" size={16} /> {config.clock.label}
          <button type="button" onClick={() => changeClock({ advance_min: config.rules.reading_every_min })}>
            +{config.rules.reading_every_min} min
          </button>
          <button type="button" onClick={() => changeClock({ advance_min: 60 })}>
            +1 h
          </button>
          <button type="button" onClick={() => changeClock({ advance_min: 1440 })}>
            +1 day
          </button>
        </span>
        <button type="button" className={`btn sm ${play ? 'soft' : 'primary'}`} onClick={() => setPlay(!play)}>
          {play ? 'Pause the city' : 'Let the city run'}
        </button>
        {busy && <Spinner small />}
      </header>

      <div className="sim-body">
        <div className="sim-map-wrap">
          <SimMap
            city={config.city}
            places={config.places}
            people={people.current}
            peopleVersion={peopleVersion}
            me={meMap}
            other={otherMap}
            rules={config.rules}
            rings={config.rings}
            neighs={nearby}
            neigh={neigh}
            mode={mode}
            layers={layers}
            trip={trip}
            focus={focus}
            onDropMe={dropMe}
            onDropOther={dropOther}
            onPickPerson={pickPerson}
            onPickNeigh={pickNeigh}
            onTrip={tripMe}
          />
          <div className="sim-tools">
            <Segmented
              value={mode}
              onChange={setMode}
              items={[
                { value: 'drag', label: 'Drag', icon: 'hand' },
                { value: 'trip', label: 'Trip', icon: 'travel' },
              ]}
            />
            {mode === 'trip' ? (
              <>
                <Segmented
                  value={speed}
                  onChange={setSpeed}
                  items={[
                    { value: 5, label: 'Walk' },
                    { value: 22, label: 'Scooter' },
                    { value: 40, label: 'Car' },
                  ]}
                />
                <p>
                  Click the map. {first(person.name)} travels there at {speed} km/h, with a location reading every {config.rules.reading_every_min} min.
                </p>
              </>
            ) : (
              <p>Drag a round marker to move that person. Click any dot to pick someone else.</p>
            )}
          </div>
          <div className="sim-legend">
            {[
              ['places', 'Neighbourhoods'],
              ['people', 'People'],
              ['neighs', 'Neighs'],
            ].map(([k, label]) => (
              <label key={k}>
                <input type="checkbox" checked={layers[k]} onChange={(e) => setLayers((l) => ({ ...l, [k]: e.target.checked }))} /> {label}
              </label>
            ))}
            <span className="sim-key">
              <i className="d home" /> home <i className="d work" /> at work <i className="d visiting" /> visiting <i className="d away" /> away
            </span>
            <span className="sim-key">
              <i className="d post" /> a neigh <i className="line zone" /> home zone <i className="line ring" /> feed rings <i className="line city" /> city edge
            </span>
          </div>
        </div>

        <aside className="sim-panel">
          <div className="sim-person-card">
            <span className={`sim-avatar k-${meMap.kind}`}>{initials(person.name)}</span>
            <div className="sim-person-text">
              <strong>
                {person.name} <small>{person.is_sim ? 'simulated' : 'sample neighbour'}</small>
              </strong>
              <span>
                Lives in {person.home.place}
                {person.work ? ` · works in ${person.work.place}` : ''} · {person.age_days} days on neigh
              </span>
              <span className="sim-tags">
                {person.newcomer && <i>newcomer</i>}
                {person.settling_until && <i>settling in</i>}
                {person.post_hold_until && <i>waiting to post from new home</i>}
                {person.paused_until && <i className="bad">paused</i>}
                {person.suspended && <i className="bad">suspended</i>}
                {person.strikes > 0 && <i className="bad">{person.strikes} strike{person.strikes > 1 ? 's' : ''}</i>}
                <i>{person.passes_today} passes today</i>
              </span>
            </div>
            <button type="button" className="icon-btn sm" onClick={() => setFocus({ ...at, zoom: 14, key: Date.now() })} aria-label="Centre the map on them" title="Centre the map on them">
              <Icon name="locate" size={18} />
            </button>
          </div>
          <div className="sim-person-acts">
            <button type="button" onClick={() => dropMe(person.home)} disabled={!awayFromHome}>
              Send home
            </button>
            {view.posting.map((o) => (
              <button type="button" key={o.from} onClick={() => act('post', { user_id: meId, from: o.from }, `${first(person.name)} posts a neigh`)}>
                Post from {o.from === 'anywhere' ? 'here' : o.from === 'here' ? o.place : o.from}
              </button>
            ))}
            <button type="button" onClick={() => act('home', { user_id: meId, lat: at.lat, lng: at.lng }, `${first(person.name)} moves home`)} disabled={!awayFromHome} title="Make where they are now their home">
              Move home here
            </button>
            <button type="button" onClick={() => act('work', { user_id: meId, lat: at.lat, lng: at.lng }, `${first(person.name)} sets a work place`)} disabled={!awayFromHome} title="Make where they are now their work or study place">
              Work here
            </button>
          </div>
          {other && (
            <div className="sim-other">
              <span className={`sim-avatar sm k-${other.presence.kind}`}>{initials(other.person.name)}</span>
              <span>
                <strong>{other.person.name}</strong>
                <small>
                  {other.person.home.place} · {other.presence.kind === 'visiting' ? `visiting ${other.presence.place}` : other.presence.kind}. Drag them on the map too.
                </small>
              </span>
              <button type="button" className="btn soft sm" onClick={() => run('', () => selectMe(other.person.id))}>
                Show their app
              </button>
              <button type="button" className="icon-btn xs" onClick={() => setOther(null)} aria-label="Let go of them">
                <Icon name="close" size={15} />
              </button>
            </div>
          )}

          <Tabs items={tabs} value={tab} onChange={setTab} className="sim-tabs" />
          <div className="sim-panel-body">
            {tab === 'explain' && <Explain explain={explain} view={view} diff={diff} legs={legs} onPickNeigh={pickNeigh} neighId={neigh?.post.id} />}
            {tab === 'neigh' && (
              <>
                {explain && neigh && (
                  <div className="sim-explain">
                    <section>
                      <h3>
                        What just happened <span>{explain.title}</span>
                      </h3>
                      {explain.error && <p className="sim-refused">Refused: {explain.error}</p>}
                      <Steps steps={explain.steps} />
                    </section>
                  </div>
                )}
                <NeighPanel
                  neigh={neigh}
                  view={view}
                  places={config.places}
                  reasons={config.reasons}
                  model={config.rules.model}
                  act={act}
                  nearby={nearby}
                  onPickNeigh={pickNeigh}
                  onClose={() => setNeigh(null)}
                />
              </>
            )}
            {tab === 'rules' && <RulesPanel rules={config.rules} dials={config.dials} onChange={changeRules} onReset={resetRules} />}
            {tab === 'city' && (
              <CityPanel
                config={config}
                counts={counts}
                onCrowd={buildCrowd}
                onClock={changeClock}
                play={play}
                setPlay={setPlay}
                pace={pace}
                setPace={setPace}
                activity={activity}
                setActivity={setActivity}
                log={log}
                travelling={travelling}
                onPickPerson={pickPerson}
                onPickNeigh={pickNeigh}
                busy={busy}
              />
            )}
            {!wide && phoneEl}
          </div>
        </aside>

        {wide && phoneEl}
      </div>
    </div>
  );
}
