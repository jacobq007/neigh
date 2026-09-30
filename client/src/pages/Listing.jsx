// One home or one thing in the Market: everything you'd ask before a visit,
// why you can trust it, and the one next step. Owners manage it from here.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { haptic, km, plural, rupees, timeAgo, waLink } from '../lib/format.js';
import { CONDITION_NOTES, HANDOVER_LABEL, OUTCOME, daysAgo, daysLeft, floorLabel, homeSize, hoursLeft, priceLabel } from '../lib/market.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { FacesLine, Photos, holdText } from '../components/Market.jsx';
import { Empty, Sheet, Spinner, Switch, TopBar } from '../components/ui.jsx';

const CONDITIONS = ['New', 'Like new', 'Good', 'Fair', 'For parts'];

function Fact({ label, value }) {
  if (value == null || value === '' || value === false) return null;
  return (
    <div className="fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Living({ icon, label, value }) {
  if (!value) return null;
  return (
    <div className="living-row">
      <Icon name={icon} size={19} />
      <span className="living-label">{label}</span>
      <span className="living-value">{value}</span>
    </div>
  );
}

const lower = (list) => list.map((s, i) => (i ? s.toLowerCase() : s)).join(' + ');

function HomeFacts({ post }) {
  const x = post.extra;
  const months = x.deposit && post.price ? Math.round(x.deposit / post.price) : null;
  const comes = [...(x.furnished_with || []).filter((f) => f !== 'AC'), x.ac_count ? plural(x.ac_count, 'AC') : (x.furnished_with || []).includes('AC') && 'AC'].filter(Boolean);
  return (
    <>
      <div className="facts">
        <Fact label="Deposit" value={x.deposit ? `${rupees(x.deposit)}${months ? ` · ${months} mo` : ''}` : 'None'} />
        <Fact label="Maintenance" value={x.maintenance === 'included' ? 'Included' : x.maintenance ? `${rupees(x.maintenance)}/mo` : 'Ask'} />
        <Fact label="Area" value={x.area_sqft && `${x.area_sqft.toLocaleString('en-IN')} sq ft`} />
        <Fact label="Floor" value={x.floor && `${floorLabel(x.floor)}${x.lift ? ' · lift' : ''}`} />
        <Fact label="Available" value={x.available} />
        <Fact label="Suits" value={x.suits} />
        <Fact label="Bathrooms" value={x.bathrooms && `${x.bathrooms}${x.balconies ? ` · ${plural(x.balconies, 'balcony', 'balconies')}` : ''}`} />
        <Fact label="Lock-in" value={x.lock_in} />
      </div>
      <h2 className="listing-h">Living here</h2>
      <div className="living">
        <Living icon="water" label="Water" value={[x.water, x.water_sources?.length && lower(x.water_sources)].filter(Boolean).join(' · ')} />
        <Living icon="bolt" label="Power backup" value={x.power} />
        <Living icon="car" label="Parking" value={x.parking} />
        <Living icon="flame" label="Cooking gas" value={x.gas} />
        <Living icon="paw" label="Pets" value={x.pets ? 'Welcome' : 'Ask first'} />
        <Living icon="sofa" label="Comes with" value={comes.length ? comes.join(', ') : x.furnishing} />
      </div>
    </>
  );
}

function ThingFacts({ post }) {
  const x = post.extra;
  const at = CONDITIONS.indexOf(x.condition);
  return (
    <>
      <div className="condition">
        <div className="condition-bar">
          {CONDITIONS.map((c, i) => (
            <span key={c} className={i === at ? 'on' : ''} />
          ))}
        </div>
        <div className="condition-labels">
          {CONDITIONS.map((c, i) => (i === at ? <strong key={c}>{c}</strong> : <span key={c}>{c}</span>))}
        </div>
        <p className="dim">{CONDITION_NOTES[x.condition]}</p>
      </div>
      {x.flaws && (
        <div className="flaws">
          <Icon name="alert" size={16} />
          <span>{x.flaws}</span>
        </div>
      )}
      <div className="facts three">
        <Fact label="Bought" value={x.bought_year && `${x.bought_year}${x.bill ? ' · bill' : ''}`} />
        <Fact label="Size" value={x.size} />
        <Fact label="Handover" value={(x.handover || []).map((h) => (h === 'drop' && x.drop_km ? `Drops within ${x.drop_km} km` : HANDOVER_LABEL[h])).join(', ')} />
      </div>
    </>
  );
}

function Trust({ listing, onVouch, vouching }) {
  const o = listing.owner;
  const v = listing.vouches;
  const home = listing.type === 'rental';
  return (
    <div className="trust">
      <div className="trust-row">
        <Icon name={o.agent ? 'alert' : 'shield'} size={20} className={o.agent ? 'warn' : 'ok'} />
        <div>
          <strong>{o.agent ? 'Agent' : home ? 'Owner, not a broker' : 'A neighbour'}</strong>
          <span>
            {o.agent
              ? `${o.name} has ${o.live_homes} homes up right now, so we show them as an agent.`
              : o.access === 'lister'
                ? 'Signed up with their phone number to list this. One number, one owner.'
                : `${o.name} got a key from a neighbour · ${o.level.name}`}
          </span>
        </div>
      </div>
      <div className="trust-row">
        {v.count ? <FacesLine people={v.preview} text="" /> : <Icon name="users" size={20} />}
        <div>
          <strong>{v.count ? `Vouched by ${plural(v.count, 'neighbour')}` : 'No vouches yet'}</strong>
          <span>
            {v.count
              ? `${v.preview.map((p) => p.name.split(' ')[0]).join(', ')} know${v.count === 1 ? 's' : ''} ${listing.mine ? 'you' : o.name.split(' ')[0]}`
              : listing.mine
                ? 'Neighbours who know you can vouch for you here.'
                : `Know ${o.name.split(' ')[0]}? Say so, it helps.`}
          </span>
        </div>
        {!listing.mine && (
          <button type="button" className={`btn sm ${v.mine ? 'soft' : 'outline'}`} onClick={onVouch} disabled={vouching}>
            {v.mine ? <><Icon name="check" size={15} /> Vouched</> : 'I know them'}
          </button>
        )}
      </div>
      <div className="trust-row">
        <Icon name="clock" size={20} />
        <div>
          <strong>{listing.status === 'closed' ? OUTCOME[listing.extra.outcome] || 'Closed' : 'Still available'}</strong>
          <span>
            Checked by the owner {daysAgo(listing.confirmed_at)}. Listings come down after 3 weeks unless they’re confirmed again.
          </span>
        </div>
      </div>
    </div>
  );
}

function OwnerRow({ owner, type }) {
  return (
    <Link to={`/u/${owner.username}`} className="owner-row">
      <Avatar user={owner} size={44} />
      <span className="owner-row-text">
        <strong>{owner.name}</strong>
        <span className="dim">
          {owner.place}
          {type === 'item' && owner.things_passed_on ? ` · ${plural(owner.things_passed_on, 'thing')} sold or given` : ''}
          {type === 'rental' && owner.live_homes > 1 ? ` · ${owner.live_homes} homes listed` : ''}
          {owner.access !== 'lister' && owner.level ? ` · Level ${owner.level.level}` : ''}
        </span>
      </span>
      <Icon name="chevronRight" size={18} className="dim" />
    </Link>
  );
}

function Contact({ listing, phone }) {
  const { showToast } = useApp();
  const number = phone || listing.contact;
  if (!number) return null;
  const guard = (e) => {
    if (listing.author.is_sample) {
      e.preventDefault();
      showToast('Sample listing. On real listings this opens WhatsApp or calls the owner.');
    }
  };
  return (
    <span className="contact">
      <a className="pill-btn wa" href={waLink(number, `Hi! I saw your listing "${listing.title}" on neigh.`)} target="_blank" rel="noreferrer" onClick={guard}>
        <Icon name="message" size={16} /> WhatsApp
      </a>
      <a className="pill-btn" href={`tel:+91${number}`} onClick={guard} aria-label="Call">
        <Icon name="phone" size={16} />
      </a>
    </span>
  );
}

// Questions anyone nearby can see, with the owner's answers.
function Questions({ listing }) {
  const { me, showToast } = useApp();
  const [chimes, setChimes] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  useEffect(() => {
    api(`/posts/${listing.id}/chimes`)
      .then(setChimes)
      .catch(() => setChimes([]));
  }, [listing.id]);
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      setChimes(await api(`/posts/${listing.id}/chimes`, { method: 'POST', body: { text } }));
      setText('');
    } catch (err) {
      showToast(err.code === 'key_needed' ? 'Asking questions needs a key from a neighbour.' : err.message, 'error');
    } finally {
      setSending(false);
    }
  };
  if (!chimes) return null;
  return (
    <section className="questions" id="chimes">
      <h2 className="listing-h">
        Ask the neighbourhood <span className="dim">{chimes.length || ''}</span>
      </h2>
      <div className="questions-box">
        {chimes.length === 0 && (
          <p className="dim">{listing.type === 'rental' ? 'No questions yet. Ask about water, noise, the society, anything.' : 'No questions yet. Ask about size, age, how it’s been used.'}</p>
        )}
        {chimes.map((c) => (
          <div key={c.id} className={`question${c.username === listing.author.username ? ' answer' : ''}`}>
            <strong>{c.name}</strong>
            {c.username === listing.author.username && <span className="owner-tag">{listing.type === 'rental' ? 'Owner' : 'Seller'}</span>}
            <span className="dim"> · {timeAgo(c.created_at)}</span>
            <p>{c.text}</p>
          </div>
        ))}
        {me.access !== 'lister' || listing.mine ? (
          <form className="question-input" onSubmit={send}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={listing.mine ? 'Answer a question…' : 'Ask people who live nearby…'} maxLength={300} aria-label="Ask a question" />
            <button className="send" disabled={!text.trim() || sending} aria-label="Send">
              <Icon name="arrowRight" size={17} strokeWidth={2.4} />
            </button>
          </form>
        ) : null}
      </div>
    </section>
  );
}

// ── The owner's side ────────────────────────────────────────────────

function OwnerPanel({ listing, reload }) {
  const { me, showToast } = useApp();
  const [mine, setMine] = useState(null);
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState({});
  const home = listing.type === 'rental';

  const load = useCallback(() => {
    api('/market/mine')
      .then((d) => setMine(d.listings.find((l) => l.id === listing.id) || null))
      .catch(() => {});
  }, [listing.id]);
  useEffect(load, [load]);

  const confirm = async () => {
    setBusy(true);
    try {
      await api(`/listings/${listing.id}/confirm`, { method: 'POST' });
      showToast(listing.status === 'closed' ? 'It’s back up.' : 'Confirmed. Up for another 3 weeks.');
      reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const close = async (outcome) => {
    setClosing(false);
    try {
      await api(`/listings/${listing.id}/close`, { method: 'POST', body: { outcome } });
      showToast(outcome === 'withdrawn' ? 'Taken down.' : `Marked as ${OUTCOME[outcome].toLowerCase()}. Congratulations!`);
      reload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  const answer = async (visit, action) => {
    try {
      await api(`/visits/${visit.id}`, { method: 'POST', body: { action, share_phone: !!share[visit.id] } });
      showToast(action === 'accept' ? `${visit.name.split(' ')[0]} can see the address now.` : 'Declined.');
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  const release = async () => {
    try {
      await api(`/listings/${listing.id}/hold`, { method: 'DELETE' });
      showToast('Released. It’s available again.');
      reload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const left = daysLeft(listing.expires_at);
  const closed = listing.status === 'closed';
  const requests = mine?.requests || [];
  return (
    <section className="owner-panel">
      <div className={`owner-status${!closed && left <= 3 ? ' due' : ''}`}>
        <div>
          <strong>{closed ? OUTCOME[listing.extra.outcome] || 'Closed' : left <= 3 ? `Comes down in ${plural(left, 'day')}` : `Up for ${left} more days`}</strong>
          <span className="dim">{listing.views != null ? `${plural(listing.views, 'neighbour')} saw it` : ''}</span>
        </div>
        <div className="owner-status-acts">
          <button type="button" className="btn sm primary" onClick={confirm} disabled={busy}>
            {closed ? 'Put it back up' : 'Still available'}
          </button>
          {!closed && (
            <button type="button" className="btn sm soft" onClick={() => setClosing(true)}>
              {home ? 'Rented?' : 'Gone?'}
            </button>
          )}
        </div>
      </div>
      {listing.held && mine?.held_by && (
        <div className="owner-hold">
          <Icon name="hand" size={20} />
          <span>
            <strong>{mine.held_by.name}</strong> is holding it for {plural(hoursLeft(listing.held.until), 'more hour')}.
          </span>
          <button type="button" className="text-btn sm" onClick={release}>
            Release
          </button>
        </div>
      )}
      {home && (
        <>
          <h2 className="listing-h">
            Visit requests <span className="dim">{requests.length || ''}</span>
          </h2>
          {requests.length === 0 && <p className="dim owner-none">No requests yet. They’ll show here and in your activity.</p>}
          {requests.map((v) => (
            <div key={v.id} className={`visit-req ${v.status}`}>
              <Avatar user={v} size={36} link />
              <div className="visit-req-text">
                <strong>{v.name}</strong>
                <span>
                  {v.slot} · {timeAgo(v.created_at)}
                </span>
                {v.note && <p>“{v.note}”</p>}
                {v.status === 'pending' ? (
                  <>
                    {me.phone && (
                      <label className="visit-share">
                        <input type="checkbox" checked={!!share[v.id]} onChange={(e) => setShare((s) => ({ ...s, [v.id]: e.target.checked }))} /> Share my number too
                      </label>
                    )}
                    <div className="visit-req-acts">
                      <button type="button" className="btn sm primary" onClick={() => answer(v, 'accept')}>
                        Yes, come by
                      </button>
                      <button type="button" className="btn sm soft" onClick={() => answer(v, 'decline')}>
                        Can’t do it
                      </button>
                    </div>
                  </>
                ) : (
                  <span className={`visit-status ${v.status}`}>{v.status === 'accepted' ? `Accepted${v.share_phone ? ' · number shared' : ''}` : 'Declined'}</span>
                )}
              </div>
            </div>
          ))}
        </>
      )}
      <Sheet open={closing} onClose={() => setClosing(false)} title={home ? 'Found a tenant?' : 'Has it gone?'}>
        <div className="menu-list">
          {(home ? ['rented', 'withdrawn'] : ['sold', 'given', 'withdrawn']).map((o) => (
            <button key={o} type="button" onClick={() => close(o)} className={o === 'withdrawn' ? 'danger' : ''}>
              <Icon name={o === 'withdrawn' ? 'trash' : 'check'} size={20} /> {o === 'withdrawn' ? 'Take it down' : `Mark as ${OUTCOME[o].toLowerCase()}`}
            </button>
          ))}
        </div>
      </Sheet>
    </section>
  );
}

// ── Next steps for a neighbour ──────────────────────────────────────

function VisitSheet({ open, onClose, listing, onDone }) {
  const { showToast } = useApp();
  const [slot, setSlot] = useState(listing.visit?.slot || listing.extra.visit_slots?.[0]);
  const [note, setNote] = useState(listing.visit?.note || '');
  const [busy, setBusy] = useState(false);
  const book = async () => {
    setBusy(true);
    try {
      await api(`/listings/${listing.id}/visit`, { method: 'POST', body: { slot, note } });
      haptic(12);
      showToast('Asked. You’ll hear back here.');
      onDone();
      onClose();
    } catch (err) {
      showToast(err.code === 'key_needed' ? 'Booking visits needs a key from a neighbour.' : err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    await api(`/listings/${listing.id}/visit`, { method: 'DELETE' }).catch(() => {});
    onDone();
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Book a visit">
      <div className="visit-sheet">
        <p className="dim">{listing.owner.name.split(' ')[0]} offered these times. Pick one; they’ll say yes or suggest another. No calls at odd hours.</p>
        <div className="slot-list">
          {(listing.extra.visit_slots || []).map((s) => (
            <button type="button" key={s} className={slot === s ? 'on' : ''} onClick={() => setSlot(s)}>
              <Icon name={slot === s ? 'check' : 'calendar'} size={18} />
              {s}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field-label">A line about you (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Family of three, moving from Surat in November" />
        </label>
        <button type="button" className="btn primary block lg" onClick={book} disabled={!slot || busy}>
          {busy ? <Spinner small /> : listing.visit ? 'Change the request' : 'Ask to visit'}
        </button>
        {listing.visit && (
          <button type="button" className="btn ghost block" onClick={cancel}>
            Cancel my request
          </button>
        )}
      </div>
    </Sheet>
  );
}

function HoldSheet({ open, onClose, listing, onDone }) {
  const { showToast } = useApp();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const free = listing.extra.mode === 'free';
  const hold = async () => {
    setBusy(true);
    try {
      onDone(await api(`/listings/${listing.id}/hold`, { method: 'POST', body: { note } }));
      haptic(15);
      showToast(`It’s yours for 24 hours. ${listing.owner.name.split(' ')[0]} knows.`);
      onClose();
    } catch (err) {
      showToast(err.code === 'key_needed' ? 'Holding things needs a key from a neighbour.' : err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={free ? 'I’d like it' : 'Hold it for me'}>
      <div className="visit-sheet">
        <p className="dim">
          Nobody else can hold it for the next 24 hours while you sort out a time. No money changes hands here: pay when it’s in your hands.
        </p>
        <label className="field">
          <span className="field-label">A note for {listing.owner.name.split(' ')[0]} (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="e.g. Can pick up Saturday morning" />
        </label>
        <button type="button" className="btn primary block lg" onClick={hold} disabled={busy}>
          {busy ? <Spinner small /> : 'Hold it for 24 hours'}
        </button>
      </div>
    </Sheet>
  );
}

export default function Listing() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { center, showToast } = useApp();
  const [listing, setListing] = useState(null);
  const [error, setError] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [vouching, setVouching] = useState(false);

  const load = useCallback(() => {
    api(withCenter(`/listings/${id}`, center))
      .then(setListing)
      .catch((err) => setError(err.message));
  }, [id, center]);
  useEffect(() => {
    setListing(null);
    setError(null);
    load();
  }, [load]);

  if (error) {
    return (
      <div className="page">
        <TopBar back title="Market" />
        <Empty icon="tag" title="Not here any more">
          {error}
        </Empty>
      </div>
    );
  }
  if (!listing) {
    return (
      <div className="page">
        <TopBar back title="" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );
  }

  const x = listing.extra;
  const home = listing.type === 'rental';
  const closed = listing.status === 'closed';
  const visit = listing.visit;
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(`/map?m=market&k=${home ? 'homes' : 'things'}`));
  const shareLink = async () => {
    const url = `${window.location.origin}/l/${listing.id}`;
    try {
      if (navigator.share) await navigator.share({ title: listing.title, url });
      else {
        await navigator.clipboard.writeText(url);
        showToast('Link copied.');
      }
    } catch {}
  };
  const vouch = async () => {
    setVouching(true);
    try {
      const r = await api(`/listings/${listing.id}/vouch`, { method: 'POST' });
      haptic();
      setListing((l) => ({ ...l, vouches: { ...l.vouches, count: r.count, mine: r.vouched } }));
      if (r.vouched) showToast('Thanks. That helps people trust it.');
      load();
    } catch (err) {
      showToast(err.code === 'key_needed' ? 'Vouching needs a key from a neighbour.' : err.message, 'error');
    } finally {
      setVouching(false);
    }
  };
  const letGo = async () => {
    try {
      await api(`/listings/${listing.id}/hold`, { method: 'DELETE' });
      showToast('Let go. Someone else can have it.');
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  let action = null;
  if (!listing.mine) {
    if (closed) action = <button className="btn lg block soft" disabled>{OUTCOME[x.outcome] || 'No longer available'}</button>;
    else if (home) {
      action = (
        <button className="btn lg block primary stacked" onClick={() => setSheet('visit')}>
          <span>{!visit ? 'Book a visit' : visit.status === 'accepted' ? 'Visit is on' : visit.status === 'declined' ? 'Try another time' : 'Visit requested'}</span>
          <small>{!visit ? `${plural(x.visit_slots?.length || 0, 'time')} offered` : visit.slot}</small>
        </button>
      );
    } else if (listing.held?.mine) {
      action = (
        <button className="btn lg block soft stacked" onClick={letGo}>
          <span>Holding it · {hoursLeft(listing.held.until)}h left</span>
          <small>Tap to let it go</small>
        </button>
      );
    } else if (listing.held) {
      action = (
        <button className="btn lg block soft stacked" disabled>
          <span>On hold</span>
          <small>Back in {hoursLeft(listing.held.until)}h if it falls through</small>
        </button>
      );
    } else {
      action = (
        <button className="btn lg block primary stacked" onClick={() => setSheet('hold')}>
          <span>{x.mode === 'free' ? 'I’d like it' : 'Hold it for me'}</span>
          <small>24 hours, no payment</small>
        </button>
      );
    }
  }

  return (
    <div className="page listing">
      <Photos photos={listing.photos} height={home ? 300 : 320}>
        <div className="photos-top">
          <button className="float-btn" onClick={goBack} aria-label="Back">
            <Icon name="back" size={20} />
          </button>
          <button className="float-btn" onClick={shareLink} aria-label="Share">
            <Icon name="share" size={19} />
          </button>
        </div>
      </Photos>

      <div className="listing-head">
        <div className="listing-price">
          <span>{priceLabel(listing)}</span>
          {home && <small>/month</small>}
          {x.negotiable && <em>Open to offers</em>}
        </div>
        <h1>{home ? `${homeSize(x)}${x.kind === 'Apartment' ? ' apartment' : ''}${x.furnishing ? ` · ${x.furnishing}` : ''}` : listing.title}</h1>
        {home && listing.title && <p className="listing-title2">{listing.title}</p>}
        <span className="dim">
          {!home && `${x.category} · `}
          {listing.place}
          {x.landmark ? `, ${x.landmark.replace(/^(near|behind|opposite)/i, (m) => m.toLowerCase())}` : ''} · {km(listing.dist)} from you
        </span>
        {listing.held && !listing.mine && <span className="listing-banner held">{holdText(listing.held)}</span>}
        {closed && <span className="listing-banner closed">{OUTCOME[x.outcome] || 'Closed'}. This one has gone.</span>}
      </div>

      {listing.mine && <OwnerPanel listing={listing} reload={load} />}

      {home && <Trust listing={listing} onVouch={vouch} vouching={vouching} />}
      {home ? <HomeFacts post={listing} /> : <ThingFacts post={listing} />}

      {listing.text && (
        <>
          <h2 className="listing-h">{home ? 'About the place' : 'About it'}</h2>
          <p className="listing-text">{listing.text}</p>
        </>
      )}

      {home && (
        <div className={`address-box${visit?.revealed?.address || listing.mine ? ' open' : ''}`}>
          <Icon name={visit?.revealed?.address || listing.mine ? 'pin' : 'lock'} size={18} />
          {listing.mine ? (
            <span>
              <strong>{x.address || 'No exact address added'}</strong>
              <small>Only people whose visit you accept see this.</small>
            </span>
          ) : visit?.revealed?.address ? (
            <span>
              <strong>{visit.revealed.address}</strong>
              <small>Shared because {listing.owner.name.split(' ')[0]} accepted your visit.</small>
            </span>
          ) : (
            <span>
              <strong>Exact address shared once your visit is accepted</strong>
              <small>Until then you see the neighbourhood, for everyone’s safety.</small>
            </span>
          )}
          {visit?.revealed?.phone && <Contact listing={listing} phone={visit.revealed.phone} />}
        </div>
      )}

      {!home && listing.meet && (
        <>
          <h2 className="listing-h">Meet halfway</h2>
          <div className="halfway">
            <svg viewBox="0 0 358 96" className="halfway-art" aria-hidden="true">
              <path d="M40 72 C 110 58, 140 52, 179 48" />
              <path d="M318 24 C 250 36, 210 44, 179 48" />
              <circle cx="40" cy="72" r="6" className="you" />
              <circle cx="318" cy="24" r="6" className="them" />
              <circle cx="179" cy="48" r="10" className="mid" />
            </svg>
            <div className="halfway-text">
              {listing.meet.shop_id ? (
                <Link to={`/s/${listing.meet.shop_id}`}>
                  <strong>{listing.meet.name}</strong>
                </Link>
              ) : (
                <strong>{listing.meet.name}</strong>
              )}
              <span className="dim">
                About {km(listing.meet.you_km)} for you, {km(listing.meet.them_km)} for {listing.owner.name.split(' ')[0]} · somewhere busy and well lit
              </span>
            </div>
          </div>
        </>
      )}

      {!home && (
        <div className="safety">
          <Icon name="shield" size={20} />
          <span>Pay once it’s in your hands. To receive money you never need to scan a QR code or enter your UPI PIN.</span>
        </div>
      )}

      {!home && <Trust listing={listing} onVouch={vouch} vouching={vouching} />}

      <OwnerRow owner={listing.owner} type={listing.type} />
      <Questions listing={listing} />

      {action && (
        <div className="action-bar">
          {listing.contact && !closed ? <Contact listing={listing} /> : (
            <a href="#chimes" className="btn soft">
              <Icon name="chime" size={18} /> Ask
            </a>
          )}
          {action}
        </div>
      )}

      <VisitSheet open={sheet === 'visit'} onClose={() => setSheet(null)} listing={listing} onDone={load} />
      <HoldSheet open={sheet === 'hold'} onClose={() => setSheet(null)} listing={listing} onDone={(l) => setListing((p) => ({ ...p, ...l }))} />
    </div>
  );
}
