import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { eventParts, km, plural, repeatLabel, rupees } from '../lib/format.js';
import Avatar, { Faces } from './Avatar.jsx';
import { Icon } from './icons.jsx';

export const styleLabel = (post) => (post.extra?.style === 'meet' ? 'Casual meet' : 'Event');

function priceLabel(post) {
  if (post.price) return rupees(post.price);
  return post.extra?.pay_own ? 'Pay your own' : 'Free';
}

// The meetup "ticket": a date stub and the essentials, with a perforation between.
export function Ticket({ post }) {
  const x = post.extra;
  const p = eventParts(post.starts_at);
  const repeat = repeatLabel(post.starts_at, x.repeat);
  return (
    <div className={`ticket${x.style === 'meet' ? ' is-meet' : ''}`}>
      <div className="ticket-stub">
        <span>{p.rel || p.month}</span>
        <strong>{p.day}</strong>
        <span>{p.weekday}</span>
      </div>
      <div className="ticket-main">
        <div className="ticket-kind">
          <Icon name={x.style === 'meet' ? 'cup' : 'ticket'} size={13} />
          {styleLabel(post)}
          {repeat && (
            <>
              <span className="sep" />
              <Icon name="repeat" size={12} /> {repeat}
            </>
          )}
        </div>
        <h4>{post.title}</h4>
        <div className="ticket-line">
          <Icon name="clock" size={14} /> {p.time}
        </div>
        <div className="ticket-line">
          {post.venue_hidden ? (
            <>
              <Icon name="lock" size={14} /> Venue shared with people going
            </>
          ) : (
            x.venue && (
              <>
                <Icon name="pin" size={14} /> {x.venue}
              </>
            )
          )}
        </div>
        <div className="ticket-tags">
          {x.first_timers && (
            <span className="tag-first">
              <Icon name="sprout" size={12} /> First-timers welcome
            </span>
          )}
          <span>{priceLabel(post)}</span>
          {post.spots_left != null && <span>{post.spots_left ? `${post.spots_left} spots left` : 'Full'}</span>}
        </div>
      </div>
    </div>
  );
}

function goingLine(post) {
  const parts = [];
  parts.push(post.going_count ? `${post.going_count} going` : 'No one yet');
  if (post.first_timers) parts.push(plural(post.first_timers, 'first-timer'));
  if (post.maybe_count) parts.push(`${post.maybe_count} maybe`);
  return parts.join(' · ');
}

export function RsvpBar({ post, onRsvp, onCheckin }) {
  const mine = post.my_rsvp;
  return (
    <div className="rsvp" onClick={(e) => e.stopPropagation()}>
      <div className="rsvp-who">
        <Faces users={post.going_preview} size={22} />
        <span>{goingLine(post)}</span>
      </div>
      {post.mine ? (
        <span className="rsvp-host">
          <Icon name="flag" size={14} /> You’re hosting
        </span>
      ) : (
        <div className="rsvp-btns">
          <button className={`rsvp-btn${mine === 'going' ? ' on' : ''}`} onClick={() => onRsvp(mine === 'going' ? null : 'going')} aria-pressed={mine === 'going'}>
            {mine === 'going' && <Icon name="check" size={15} strokeWidth={2.4} />}
            Going
          </button>
          <button className={`rsvp-btn soft${mine === 'maybe' ? ' on' : ''}`} onClick={() => onRsvp(mine === 'maybe' ? null : 'maybe')} aria-pressed={mine === 'maybe'}>
            Maybe
          </button>
        </div>
      )}
      {post.can_checkin && (
        <button className={`checkin${post.checked_in ? ' done' : ''}`} onClick={onCheckin} disabled={post.checked_in}>
          <Icon name="here" size={18} />
          {post.checked_in ? `You’re here · ${post.here_count} here now` : `It’s on now — I’m here${post.here_count ? ` · ${post.here_count} here` : ''}`}
        </button>
      )}
    </div>
  );
}

// Compact row for lists: the Meet tab, a group page, a profile's plans.
export function MeetupRow({ post, showDate = false }) {
  const x = post.extra;
  const p = eventParts(post.starts_at);
  const where = post.venue_hidden || !x.venue ? post.place : x.venue;
  return (
    <Link to={`/n/${post.id}`} className="mrow">
      <div className="mrow-time">
        {showDate && <span className="mrow-day">{p.rel || `${p.weekday} ${p.day}`}</span>}
        <strong>{p.time.replace(' ', ' ')}</strong>
        {x.repeat && <Icon name="repeat" size={12} />}
      </div>
      <div className="mrow-main">
        <div className="mrow-kind">
          <Icon name={x.style === 'meet' ? 'cup' : 'ticket'} size={12} />
          {styleLabel(post)}
          {post.group && ` · ${post.group.name}`}
        </div>
        <strong className="mrow-title">{post.title}</strong>
        <span className="mrow-where">
          {where} · {km(post.dist)}
        </span>
        <div className="mrow-meta">
          <Faces users={post.going_preview?.slice(0, 3)} size={18} />
          <span>{goingLine(post)}</span>
          {post.mine ? <span className="mrow-me">Hosting</span> : post.my_rsvp && <span className="mrow-me">{post.my_rsvp === 'going' ? 'Going' : 'Maybe'}</span>}
          {x.first_timers && !post.my_rsvp && !post.mine && (
            <span className="mrow-first">
              <Icon name="sprout" size={12} />
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

// An .ics file so the meetup lands in the phone's calendar, repeats included.
function calendarFile(post) {
  const x = post.extra;
  const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(post.starts_at);
  const end = new Date(start.getTime() + 2 * 3600e3);
  const esc = (s = '') => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  let rule = '';
  if (x.repeat === 'daily') rule = 'RRULE:FREQ=DAILY';
  if (x.repeat === 'weekly') rule = 'RRULE:FREQ=WEEKLY';
  if (x.repeat === 'fortnightly') rule = 'RRULE:FREQ=WEEKLY;INTERVAL=2';
  if (x.repeat === 'monthly') {
    const p = eventParts(post.starts_at);
    const nth = Math.min(Math.ceil(Number(p.day) / 7), 4);
    rule = `RRULE:FREQ=MONTHLY;BYDAY=${nth}${p.weekday.slice(0, 2).toUpperCase()}`;
  }
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//neigh//meetups//EN',
    'BEGIN:VEVENT',
    `UID:neigh-${post.id}@neigh`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    rule,
    `SUMMARY:${esc(post.title)}`,
    `LOCATION:${esc(post.venue_hidden ? post.place : x.venue || post.place)}`,
    `DESCRIPTION:${esc([post.text, x.find_us && `How to find us: ${x.find_us}`, `${window.location.origin}/n/${post.id}`].filter(Boolean).join('\n\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${post.title.replace(/[^\w]+/g, '-').toLowerCase()}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PeopleList({ title, people, note }) {
  if (!people?.length) return null;
  return (
    <div className="people">
      <h4>
        {title} <span className="dim">{people.length}</span>
      </h4>
      {note && <p className="people-note">{note}</p>}
      <div className="people-grid">
        {people.map((u) => (
          <Link to={`/u/${u.username}`} key={u.username} className="person">
            <Avatar user={u} size={44} />
            <span>{u.name.split(' ')[0]}</span>
            {u.first_timer && <small>First time</small>}
          </Link>
        ))}
      </div>
    </div>
  );
}

// Everything below the ticket on a meetup's own page.
export function MeetupDetails({ post }) {
  const x = post.extra;
  const [people, setPeople] = useState(null);
  useEffect(() => {
    api(`/posts/${post.id}/people`)
      .then(setPeople)
      .catch(() => {});
  }, [post.id, post.going_count, post.maybe_count, post.here_count]);

  const facts = [
    x.style === 'meet' && { icon: 'users', text: 'A casual meet: a public place, low pressure, come as you are.' },
    x.first_timers && { icon: 'sprout', text: 'First-timers welcome. Say it’s your first time and the host will introduce you around.' },
    { icon: 'rupee', text: post.price ? `${rupees(post.price)} per person.` : x.pay_own ? 'Everyone pays for their own order.' : 'Free.' },
    x.capacity && { icon: 'ticket', text: `${x.capacity} spots${post.spots_left != null ? `, ${post.spots_left} left` : ''}.` },
    x.repeat && { icon: 'repeat', text: `${repeatLabel(post.starts_at, x.repeat)}. RSVPs reset after each one.` },
    x.venue_private && { icon: 'lock', text: 'The host shares the exact venue with people who are going.' },
  ].filter(Boolean);

  return (
    <section className="meetup-details" onClick={(e) => e.stopPropagation()}>
      <Link to={`/u/${post.author.username}`} className="host-card">
        <Avatar user={post.author} size={40} />
        <span>
          <small>Hosted by</small>
          <strong>{post.author.business_name || post.author.name}</strong>
        </span>
        <Icon name="chevronRight" size={18} />
      </Link>

      {x.find_us && (
        <div className="find-us">
          <Icon name="flag" size={18} />
          <span>
            <small>How to find us</small>
            {x.find_us}
          </span>
        </div>
      )}
      {post.venue_hidden && (
        <div className="find-us muted">
          <Icon name="lock" size={18} />
          <span>
            <small>Venue</small>
            Say you’re going and the venue and how to find the group will show up here.
          </span>
        </div>
      )}

      <ul className="facts">
        {facts.map((f) => (
          <li key={f.text}>
            <Icon name={f.icon} size={17} />
            {f.text}
          </li>
        ))}
      </ul>

      <button className="btn soft block" onClick={() => calendarFile(post)}>
        <Icon name="calendar" size={18} /> Add to calendar
      </button>

      {people && (
        <>
          <PeopleList title="Here now" people={people.here} />
          <PeopleList
            title="Going"
            people={people.going}
            note={people.going.some((p) => p.first_timer) ? 'First time at a meetup? Look out for them and say hello.' : null}
          />
          <PeopleList title="Maybe" people={people.maybe} />
        </>
      )}
      {post.went_total > 0 && (
        <p className="went-total">
          <Icon name="footsteps" size={15} /> {plural(post.went_total, 'neighbour has', 'neighbours have')} shown up to this so far.
        </p>
      )}
    </section>
  );
}
