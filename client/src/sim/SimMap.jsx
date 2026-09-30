// The city, drawn. Everyone is a dot; each neighbourhood has a circle for its
// range; the selected person has their home zone and the rings their feed
// reaches. Drag a person to move them, or click the map in Trip mode to send
// them somewhere at a chosen speed.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { addTiles } from '../lib/map.js';
import { iconMarkup } from '../components/icons.jsx';
import { initials } from './api.js';

const STATE_COLOR = ['#5b6472', '#2f6fed', '#ff5a36', '#e03131'];
const ACCENT = '#ff5a36';
const INK = '#0e0e10';

const personIcon = (label, cls) =>
  L.divIcon({ className: 'sim-icon-wrap', html: `<div class="sim-person ${cls}">${label}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] });
const glyphIcon = (name, cls) =>
  L.divIcon({ className: 'sim-icon-wrap', html: `<div class="sim-glyph ${cls}">${iconMarkup(name, 14, 2.2)}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] });
const labelIcon = (html, cls = '') => L.divIcon({ className: 'sim-icon-wrap', html: `<div class="sim-label ${cls}">${html}</div>`, iconSize: [0, 0], iconAnchor: [0, 0] });

export default function SimMap({ city, places, people, peopleVersion, me, other, rules, rings, neighs, neigh, mode, layers, trip, onDropMe, onDropOther, onPickPerson, onPickNeigh, onTrip, focus }) {
  const el = useRef(null);
  const m = useRef(null);
  // Latest handlers, so Leaflet listeners set up once never go stale.
  const cb = useRef({});
  cb.current = { onDropMe, onDropOther, onPickPerson, onPickNeigh, onTrip, mode };

  useEffect(() => {
    const map = L.map(el.current, { preferCanvas: true, zoomControl: false, fadeAnimation: false }).setView([city.lat, city.lng], 12);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    addTiles(map);
    const canvas = L.canvas({ padding: 0.5 });
    m.current = {
      map,
      canvas,
      placesLayer: L.layerGroup().addTo(map),
      ringsLayer: L.layerGroup().addTo(map),
      peopleLayer: L.layerGroup().addTo(map),
      neighsLayer: L.layerGroup().addTo(map),
      neighLayer: L.layerGroup().addTo(map),
      meLayer: L.layerGroup().addTo(map),
      dots: new Map(),
    };
    map.on('click', (e) => cb.current.mode === 'trip' && cb.current.onTrip?.(e.latlng));
    const t = setTimeout(() => map.invalidateSize(), 120);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el.current);
    return () => {
      clearTimeout(t);
      ro.disconnect();
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    el.current.classList.toggle('trip-mode', mode === 'trip');
  }, [mode]);

  // Neighbourhoods: a circle for each one's range (half the way to its
  // nearest neighbour), its name, and where the selected neigh stands there.
  useEffect(() => {
    const { placesLayer } = m.current;
    placesLayer.clearLayers();
    if (!layers.places) return;
    const status = Object.fromEntries((neigh?.places || []).map((s) => [s.place_id, s]));
    for (const p of places) {
      const isZone = me?.zonePlaceId === p.id;
      const isCand = me?.candidatePlaceId === p.id;
      const s = status[p.id];
      const origin = neigh?.origin.place_id === p.id;
      L.circle([p.lat, p.lng], {
        radius: p.radius_km * 1000,
        color: s?.arrived ? '#17a05d' : isZone ? ACCENT : isCand ? '#b86e00' : '#8a8a90',
        weight: s?.arrived || isZone ? 2 : 1,
        dashArray: isCand ? '5 6' : null,
        fillColor: s?.arrived ? '#17a05d' : origin ? INK : isZone ? ACCENT : '#8a8a90',
        fillOpacity: s?.arrived ? 0.16 : origin ? 0.1 : isZone ? 0.07 : 0.025,
        interactive: false,
        renderer: m.current.canvas,
      }).addTo(placesLayer);
      const badge = s ? `<b class="${s.arrived ? 'ok' : ''}">${s.arrived ? 'arrived' : `${s.score}/${s.needed}`}</b>` : '';
      L.marker([p.lat, p.lng], {
        icon: labelIcon(`${p.name}${badge}<small>${p.residents} live here · needs ${p.needed}</small>`, isZone ? 'zone' : ''),
        interactive: false,
        keyboard: false,
        zIndexOffset: -500,
      }).addTo(placesLayer);
    }
  }, [places, layers.places, me?.zonePlaceId, me?.candidatePlaceId, neigh]);

  // Everyone as a dot, coloured by where the app thinks they are. Only dots
  // that changed are touched, so a thousand people stay smooth.
  useEffect(() => {
    const { peopleLayer, dots, canvas } = m.current;
    if (!layers.people) {
      peopleLayer.clearLayers();
      dots.clear();
      return;
    }
    const seen = new Set();
    for (const row of people) {
      const [id, lat, lng, , state, isSim] = row;
      seen.add(id);
      if (id === me?.id || id === other?.id) {
        const old = dots.get(id);
        if (old) {
          peopleLayer.removeLayer(old.marker);
          dots.delete(id);
        }
        continue;
      }
      const d = dots.get(id);
      if (!d) {
        const marker = L.circleMarker([lat, lng], {
          renderer: canvas,
          radius: isSim ? 3 : 4.5,
          weight: isSim ? 0.8 : 1.5,
          color: '#ffffff',
          fillColor: STATE_COLOR[state],
          fillOpacity: isSim ? 0.85 : 1,
        })
          .on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            cb.current.onPickPerson?.(id);
          })
          .addTo(peopleLayer);
        dots.set(id, { marker, lat, lng, state });
      } else {
        if (d.lat !== lat || d.lng !== lng) {
          d.marker.setLatLng([lat, lng]);
          d.lat = lat;
          d.lng = lng;
        }
        if (d.state !== state) {
          d.marker.setStyle({ fillColor: STATE_COLOR[state] });
          d.state = state;
        }
      }
    }
    for (const [id, d] of dots) {
      if (!seen.has(id)) {
        peopleLayer.removeLayer(d.marker);
        dots.delete(id);
      }
    }
  }, [people, peopleVersion, layers.people, me?.id, other?.id]);

  // The selected person: where they are (draggable), their home and its
  // zone, their work place, the city's edge, and the rings of their feed.
  useEffect(() => {
    const { meLayer, ringsLayer, map } = m.current;
    meLayer.clearLayers();
    ringsLayer.clearLayers();
    if (!me) return;
    const at = me.here || me.home;
    L.circle([city.lat, city.lng], { radius: rules.city_km * 1000, color: INK, weight: 1, dashArray: '2 8', fill: false, interactive: false }).addTo(ringsLayer);
    // Home zone.
    L.circle([me.home.lat, me.home.lng], { radius: rules.home_zone_km * 1000, color: INK, weight: 1.5, fillColor: INK, fillOpacity: 0.04, interactive: false }).addTo(ringsLayer);
    L.marker([me.home.lat, me.home.lng], { icon: glyphIcon('house', 'home'), interactive: false, zIndexOffset: 300 }).addTo(meLayer);
    if (me.work) {
      L.circle([me.work.lat, me.work.lng], { radius: rules.home_zone_km * 1000, color: '#2f6fed', weight: 1.2, fillColor: '#2f6fed', fillOpacity: 0.04, interactive: false }).addTo(ringsLayer);
      L.marker([me.work.lat, me.work.lng], { icon: glyphIcon('shop', 'work'), interactive: false, zIndexOffset: 300 }).addTo(meLayer);
    }
    // The feed's rings, around wherever the feed is centred.
    rings.slice(0, 3).forEach((km, i) => {
      L.circle([me.center.lat, me.center.lng], {
        radius: km * 1000,
        color: ACCENT,
        weight: i === 0 ? 2 : 1.2,
        opacity: i === 0 ? 0.9 : 0.55,
        dashArray: '5 7',
        fillColor: ACCENT,
        fillOpacity: i === 0 ? 0.06 : 0,
        interactive: false,
      }).addTo(ringsLayer);
      const edge = L.latLng(me.center.lat, me.center.lng).toBounds(km * 2000).getNorth();
      L.marker([edge, me.center.lng], { icon: labelIcon(`${km} km`, 'ring'), interactive: false, keyboard: false }).addTo(ringsLayer);
    });
    if (me.here) L.polyline([[me.home.lat, me.home.lng], [at.lat, at.lng]], { color: INK, weight: 1.2, dashArray: '3 6', interactive: false }).addTo(ringsLayer);
    const marker = L.marker([at.lat, at.lng], { icon: personIcon(initials(me.name), `me k-${me.kind}`), draggable: true, zIndexOffset: 1000, title: `${me.name}: drag to move` }).addTo(meLayer);
    marker.on('dragend', () => cb.current.onDropMe?.(marker.getLatLng()));
    m.current.meMarker = marker;
    // Keep them in view without jumping about.
    if (!map.getBounds().pad(-0.1).contains([at.lat, at.lng])) map.panTo([at.lat, at.lng]);
  }, [me, rules.home_zone_km, rules.city_km, rings, city]);

  // A second person you can also drag about.
  useEffect(() => {
    const layer = m.current.otherLayer || (m.current.otherLayer = L.layerGroup().addTo(m.current.map));
    layer.clearLayers();
    if (!other) return;
    const marker = L.marker([other.lat, other.lng], { icon: personIcon(initials(other.name), `other k-${other.kind}`), draggable: true, zIndexOffset: 900, title: `${other.name}: drag to move` }).addTo(layer);
    marker.on('dragend', () => cb.current.onDropOther?.(marker.getLatLng()));
    L.marker([other.home.lat, other.home.lng], { icon: glyphIcon('house', 'other-home'), interactive: false }).addTo(layer);
    L.polyline([[other.home.lat, other.home.lng], [other.lat, other.lng]], { color: INK, weight: 1, dashArray: '2 5', interactive: false }).addTo(layer);
  }, [other]);

  // Neighs near the person, as small dark dots you can pick.
  useEffect(() => {
    const { neighsLayer, canvas } = m.current;
    neighsLayer.clearLayers();
    if (!layers.neighs) return;
    for (const n of neighs) {
      L.circleMarker([n.lat, n.lng], {
        renderer: canvas,
        radius: n.id === neigh?.post.id ? 8 : 3.5,
        color: n.hidden ? '#e03131' : n.reached ? '#17a05d' : INK,
        weight: n.id === neigh?.post.id ? 3 : 1.5,
        fillColor: '#ffffff',
        fillOpacity: 1,
      })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          cb.current.onPickNeigh?.(n.id);
        })
        .bindTooltip(`${n.text.slice(0, 70)}${n.text.length > 70 ? '…' : ''}`, { direction: 'top', offset: [0, -4] })
        .addTo(neighsLayer);
    }
  }, [neighs, layers.neighs, neigh?.post.id]);

  // The selected neigh: where it started, and a line to each neighbourhood
  // it has arrived in.
  useEffect(() => {
    const { neighLayer } = m.current;
    neighLayer.clearLayers();
    if (!neigh) return;
    const from = [neigh.post.lat, neigh.post.lng];
    for (const a of neigh.arrivals) {
      const p = places.find((x) => x.id === a.place_id);
      if (p) L.polyline([from, [p.lat, p.lng]], { color: '#17a05d', weight: 2.5, opacity: 0.85, interactive: false }).addTo(neighLayer);
    }
    L.marker(from, { icon: glyphIcon('wave', 'origin'), interactive: false, zIndexOffset: 800 }).addTo(neighLayer);
  }, [neigh, places]);

  // Play a trip: the marker moves along the readings the app would take.
  useEffect(() => {
    if (!trip) return;
    const marker = m.current.meMarker;
    if (!marker) return;
    let i = 0;
    const node = marker.getElement();
    node?.classList.add('moving');
    const timer = setInterval(() => {
      const leg = trip.legs[i++];
      if (!leg) {
        clearInterval(timer);
        node?.classList.remove('moving');
        trip.done();
        return;
      }
      marker.setLatLng([leg.lat, leg.lng]);
    }, 320);
    return () => {
      clearInterval(timer);
      node?.classList.remove('moving');
    };
  }, [trip]);

  useEffect(() => {
    if (focus) m.current.map.flyTo([focus.lat, focus.lng], Math.max(m.current.map.getZoom(), focus.zoom || 13), { duration: 0.6 });
  }, [focus]);

  return <div ref={el} className="sim-map" />;
}
